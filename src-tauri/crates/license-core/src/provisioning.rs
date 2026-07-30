//! Restart-safe provisioning of installation and activation resources.
//!
//! Provisioning has an unavoidable window: the provider commits a key or a
//! counter before the controller can record its identity durably. The fix is
//! not to shrink the window but to make re-entering it *idempotent*, so a
//! repeated attempt rediscovers the same resource instead of orphaning it,
//! creating a second one, or resetting a live counter.
//!
//! Every function here is safe to call again after a crash at any point.

use license_core_platform::{
    provision_device_key, CounterSlot, DeviceKeyProvider, DeviceKeyRegistry, KeyHandle, KeyPurpose,
    ProvisionOutcome, RollbackCounterRegistry, RollbackCounterSlotFactory,
};
use license_protocol::{derive_device_id, derive_key_id};

use crate::activation::{
    ActivationRecordV1, ActivationResourcesV1, CounterResourceRefV1, InstallationSlotV1,
    KeyResourceRefV1, StagedActivationV1,
};
use crate::{CoreError, CoreErrorCode};

/// Installation identity resolved from a durable first-installation plan.
#[derive(Debug, Clone)]
pub struct ProvisionedInstallation {
    pub identity_key: KeyHandle,
    pub identity_public_key: Vec<u8>,
    pub device_id: String,
    pub outcome: ProvisionOutcome,
}

/// Activation resources resolved from a durable staging plan.
pub struct ProvisionedActivation {
    pub resources: ActivationResourcesV1,
    pub counter: CounterSlot,
    pub binding_key: KeyHandle,
    pub binding_public_key: Vec<u8>,
    pub state_signing_key: KeyHandle,
    pub state_public_key: Vec<u8>,
}

impl std::fmt::Debug for ProvisionedActivation {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("ProvisionedActivation")
            .field("resources", &self.resources)
            .field("counter", &self.counter)
            .field("binding_key", &self.binding_key)
            .field("state_signing_key", &self.state_signing_key)
            .finish_non_exhaustive()
    }
}

/// Opens or creates the installation-scoped Device Identity Key named by a
/// durable first-installation plan.
///
/// The installation identity survives reactivation, so this never regenerates
/// an existing key and never silently adopts a different one.
pub fn provision_installation_identity(
    record: &ActivationRecordV1,
    keys: &dyn DeviceKeyRegistry,
) -> Result<ProvisionedInstallation, CoreError> {
    let installation_id = record.installation.installation_id();
    let locator = record.installation.identity_key();
    let provider = keys
        .resolve_device_keys(&locator.provider_id)
        .map_err(CoreError::from_provider)?;
    let (identity_key, outcome) =
        provision_device_key(provider.as_ref(), installation_id, KeyPurpose::Identity)
            .map_err(CoreError::from_provider)?;
    let identity_public_key = provider
        .public_key(&identity_key)
        .map_err(CoreError::from_provider)?;
    let device_id = derive_device_id(&identity_public_key).map_err(|error| {
        CoreError::new(
            CoreErrorCode::TamperDetected,
            format!(
                "identity provider returned an invalid public key: {}",
                error.detail
            ),
        )
    })?;

    if let InstallationSlotV1::Ready {
        device_id: recorded,
        ..
    } = &record.installation
    {
        if *recorded != device_id {
            return Err(CoreError::new(
                CoreErrorCode::DeviceMismatch,
                "identity key no longer derives the recorded device_id",
            ));
        }
    }

    Ok(ProvisionedInstallation {
        identity_key,
        identity_public_key,
        device_id,
        outcome,
    })
}

/// Resolves the record's staged activation into live, identity-confirmed
/// resources.
///
/// A `Planned` staging is provisioned idempotently; a `ResourcesReady` staging
/// is only reopened and re-verified, never re-created. In both cases the
/// returned `counter_id` is exactly the one the provider owns, so an
/// interrupted attempt cannot lose it.
pub fn provision_staged_activation(
    record: &ActivationRecordV1,
    keys: &dyn DeviceKeyRegistry,
    counters: &dyn RollbackCounterRegistry,
) -> Result<ProvisionedActivation, CoreError> {
    let staging = record.staging.as_ref().ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::InvalidState,
            "activation record has no staged activation",
        )
    })?;
    let committed_activation_id = record
        .committed
        .as_ref()
        .map(|committed| committed.resources.activation_id.as_str());
    if committed_activation_id == Some(staging.activation_id()) {
        return Err(CoreError::new(
            CoreErrorCode::InvalidState,
            "staged and committed activations must be distinct",
        ));
    }

    match staging {
        StagedActivationV1::Planned {
            activation_id,
            binding_key,
            state_signing_key,
            counter_provider_id,
        } => {
            let resolved = resolve_activation_keys(
                keys,
                activation_id,
                binding_key,
                state_signing_key,
                KeyMode::Provision,
            )?;
            let factory = counters
                .resolve_counters(counter_provider_id)
                .map_err(CoreError::from_provider)?;
            // Pool-backed factories must not hand this activation a slot that
            // committed or retired metadata still owns.
            let reserved: Vec<&str> = [
                record
                    .committed
                    .as_ref()
                    .map(|committed| committed.resources.counter.counter_id.as_str()),
                record
                    .retired
                    .as_ref()
                    .map(|retired| retired.resources.counter.counter_id.as_str()),
            ]
            .into_iter()
            .flatten()
            .collect();
            let counter = provision_staged_counter(factory.as_ref(), activation_id, &reserved)?;
            let resources = ActivationResourcesV1 {
                activation_id: activation_id.clone(),
                binding_key: binding_key.clone(),
                state_signing_key: state_signing_key.clone(),
                state_key_id: resolved.state_key_id.clone(),
                counter: CounterResourceRefV1 {
                    provider_id: counter.provider_id().to_owned(),
                    counter_id: counter.counter_id().to_owned(),
                },
            };
            Ok(ProvisionedActivation {
                resources,
                counter,
                binding_key: resolved.binding_key,
                binding_public_key: resolved.binding_public_key,
                state_signing_key: resolved.state_signing_key,
                state_public_key: resolved.state_public_key,
            })
        }
        StagedActivationV1::ResourcesReady { resources } => {
            let resolved = resolve_activation_keys(
                keys,
                &resources.activation_id,
                &resources.binding_key,
                &resources.state_signing_key,
                KeyMode::OpenOnly,
            )?;
            if resolved.state_key_id != resources.state_key_id {
                return Err(CoreError::new(
                    CoreErrorCode::StateBindingMismatch,
                    "state signing key no longer derives the recorded state_key_id",
                ));
            }
            let factory = counters
                .resolve_counters(&resources.counter.provider_id)
                .map_err(CoreError::from_provider)?;
            let counter = factory
                .open_slot(&resources.activation_id, &resources.counter.counter_id)
                .map_err(CoreError::from_provider)?;
            counter
                .confirm_identity()
                .map_err(CoreError::from_provider)?;
            Ok(ProvisionedActivation {
                resources: resources.clone(),
                counter,
                binding_key: resolved.binding_key,
                binding_public_key: resolved.binding_public_key,
                state_signing_key: resolved.state_signing_key,
                state_public_key: resolved.state_public_key,
            })
        }
    }
}

/// Reopens the committed activation's resources without any provisioning.
pub fn open_committed_activation(
    record: &ActivationRecordV1,
    keys: &dyn DeviceKeyRegistry,
    counters: &dyn RollbackCounterRegistry,
) -> Result<ProvisionedActivation, CoreError> {
    let committed = record.committed.as_ref().ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::InvalidState,
            "activation record has no committed activation",
        )
    })?;
    let resources = &committed.resources;
    let resolved = resolve_activation_keys(
        keys,
        &resources.activation_id,
        &resources.binding_key,
        &resources.state_signing_key,
        KeyMode::OpenOnly,
    )?;
    if resolved.state_key_id != resources.state_key_id {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            "state signing key no longer derives the recorded state_key_id",
        ));
    }
    let factory = counters
        .resolve_counters(&resources.counter.provider_id)
        .map_err(CoreError::from_provider)?;
    let counter = factory
        .open_slot(&resources.activation_id, &resources.counter.counter_id)
        .map_err(CoreError::from_provider)?;
    counter
        .confirm_identity()
        .map_err(CoreError::from_provider)?;
    Ok(ProvisionedActivation {
        resources: resources.clone(),
        counter,
        binding_key: resolved.binding_key,
        binding_public_key: resolved.binding_public_key,
        state_signing_key: resolved.state_signing_key,
        state_public_key: resolved.state_public_key,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum KeyMode {
    Provision,
    OpenOnly,
}

struct ResolvedActivationKeys {
    binding_key: KeyHandle,
    binding_public_key: Vec<u8>,
    state_signing_key: KeyHandle,
    state_public_key: Vec<u8>,
    state_key_id: String,
}

fn resolve_activation_keys(
    keys: &dyn DeviceKeyRegistry,
    activation_id: &str,
    binding_locator: &KeyResourceRefV1,
    state_locator: &KeyResourceRefV1,
    mode: KeyMode,
) -> Result<ResolvedActivationKeys, CoreError> {
    let binding_provider = keys
        .resolve_device_keys(&binding_locator.provider_id)
        .map_err(CoreError::from_provider)?;
    let state_provider = keys
        .resolve_device_keys(&state_locator.provider_id)
        .map_err(CoreError::from_provider)?;

    let binding_key = open_or_provision(
        binding_provider.as_ref(),
        activation_id,
        KeyPurpose::LicenseBinding,
        mode,
    )?;
    let state_signing_key = open_or_provision(
        state_provider.as_ref(),
        activation_id,
        KeyPurpose::StateSigning,
        mode,
    )?;
    if binding_key == state_signing_key {
        return Err(CoreError::new(
            CoreErrorCode::TamperDetected,
            "license-binding and state-signing keys resolved to one handle",
        ));
    }

    let binding_public_key = binding_provider
        .public_key(&binding_key)
        .map_err(CoreError::from_provider)?;
    let state_public_key = state_provider
        .public_key(&state_signing_key)
        .map_err(CoreError::from_provider)?;
    if binding_public_key == state_public_key {
        return Err(CoreError::new(
            CoreErrorCode::TamperDetected,
            "license-binding and state-signing keys share one public key",
        ));
    }
    let state_key_id = derive_key_id(&state_public_key).map_err(|error| {
        CoreError::new(
            CoreErrorCode::TamperDetected,
            format!(
                "state signing provider returned an invalid public key: {}",
                error.detail
            ),
        )
    })?;

    Ok(ResolvedActivationKeys {
        binding_key,
        binding_public_key,
        state_signing_key,
        state_public_key,
        state_key_id,
    })
}

fn open_or_provision(
    provider: &dyn DeviceKeyProvider,
    scope_id: &str,
    purpose: KeyPurpose,
    mode: KeyMode,
) -> Result<KeyHandle, CoreError> {
    match mode {
        KeyMode::Provision => provision_device_key(provider, scope_id, purpose)
            .map(|(handle, _)| handle)
            .map_err(CoreError::from_provider),
        KeyMode::OpenOnly => provider
            .open_key(scope_id, purpose)
            .map_err(CoreError::from_provider),
    }
}

/// Resumable counter provisioning for a staged activation.
///
/// Discovers an existing slot before creating a new one, so a crash between
/// provider-side counter creation and durable `counter_id` recording is
/// recoverable by repeating this call. A discovered slot is verified to start
/// at logical `0`; any non-zero generation means the slot belongs to a
/// different activation and is rejected.
fn provision_staged_counter(
    factory: &dyn RollbackCounterSlotFactory,
    activation_id: &str,
    reserved: &[&str],
) -> Result<CounterSlot, CoreError> {
    factory
        .reserve_slots(reserved)
        .map_err(CoreError::from_provider)?;
    let counter = if let Some(discovered) = factory
        .discover_slot(activation_id)
        .map_err(CoreError::from_provider)?
    {
        discovered
    } else {
        factory
            .provision_slot(activation_id)
            .map_err(CoreError::from_provider)?
    };
    let value = counter.read().map_err(CoreError::from_provider)?;
    if value != 0 {
        return Err(CoreError::new(
            CoreErrorCode::CounterRollbackOrReset,
            format!("staged counter for {activation_id} reports generation {value} instead of 0"),
        ));
    }
    Ok(counter)
}
