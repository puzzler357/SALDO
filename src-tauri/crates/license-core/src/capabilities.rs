pub use license_core_platform::{
    ActiveKeyCapabilities, AttestationCapabilityObservation, KeyCapabilityObservation,
    RollbackCapabilityObservation, VirtualizationCapabilityObservation,
};
use license_core_platform::{
    AttestationObject, AttestationPolicy, CapabilityProbe, CounterHandle, DeviceKeyProvider,
    KeyHandle, KeyPurpose, PermanentCode, PlatformAttestation, ProviderError,
};
use license_protocol::{
    derive_key_id, AttestationLevel, KeyAlgorithm, KeyProtection, SecurityCapabilities, Validate,
    Virtualization,
};
use sha2::{Digest, Sha256};

use crate::{CoreError, CoreErrorCode};

/// An authoritative snapshot that can only be produced by
/// [`CapabilityComposer`].
#[derive(Debug, PartialEq, Eq)]
pub struct ProbedSecurityCapabilities {
    snapshot: SecurityCapabilities,
    key_binding: (String, String, [KeyHandle; 3]),
    counter_binding: (String, CounterHandle, String),
    attestation_binding: Option<([u8; 32], [u8; 32], String)>,
}

pub(crate) struct ActivationCapabilityContext<'a> {
    pub installation_id: &'a str,
    pub activation_id: &'a str,
    pub identity: &'a KeyHandle,
    pub license_binding: &'a KeyHandle,
    pub state_signing: &'a KeyHandle,
    pub counter: &'a CounterHandle,
    pub counter_id: &'a str,
    pub request_challenge: &'a [u8],
    pub product_id: &'a str,
    pub attestation: Option<&'a AttestationObject>,
}

impl ProbedSecurityCapabilities {
    pub fn snapshot(&self) -> &SecurityCapabilities {
        &self.snapshot
    }

    pub(crate) fn matches_activation_context(
        &self,
        context: ActivationCapabilityContext<'_>,
    ) -> bool {
        let (bound_installation_id, bound_activation_id, handles) = &self.key_binding;
        let keys_match = bound_installation_id == context.installation_id
            && bound_activation_id == context.activation_id
            && handles
                == &[
                    context.identity.clone(),
                    context.license_binding.clone(),
                    context.state_signing.clone(),
                ];
        let (counter_activation_id, bound_counter, bound_counter_id) = &self.counter_binding;
        let counter_matches = counter_activation_id == context.activation_id
            && bound_counter == context.counter
            && bound_counter_id == context.counter_id;
        let request_challenge_sha256: [u8; 32] = Sha256::digest(context.request_challenge).into();
        let attestation_matches = match (
            self.attestation_binding.as_ref(),
            context.attestation.map(attestation_object_sha256),
        ) {
            (
                Some((expected_evidence, expected_challenge_sha256, expected_product_id)),
                Some(actual_evidence),
            ) => {
                *expected_evidence == actual_evidence
                    && *expected_challenge_sha256 == request_challenge_sha256
                    && expected_product_id == context.product_id
            }
            (None, None) => matches!(self.snapshot.attestation, AttestationLevel::None),
            _ => false,
        };
        keys_match && counter_matches && attestation_matches
    }
}

pub struct CapabilityComposer<'a> {
    active_keys: &'a dyn CapabilityProbe<ActiveKeyCapabilities>,
    rollback: &'a dyn CapabilityProbe<RollbackCapabilityObservation>,
    attestation: &'a dyn CapabilityProbe<AttestationCapabilityObservation>,
    virtualization: &'a dyn CapabilityProbe<VirtualizationCapabilityObservation>,
}

impl<'a> CapabilityComposer<'a> {
    pub fn new(
        active_keys: &'a dyn CapabilityProbe<ActiveKeyCapabilities>,
        rollback: &'a dyn CapabilityProbe<RollbackCapabilityObservation>,
        attestation: &'a dyn CapabilityProbe<AttestationCapabilityObservation>,
        virtualization: &'a dyn CapabilityProbe<VirtualizationCapabilityObservation>,
    ) -> Self {
        Self {
            active_keys,
            rollback,
            attestation,
            virtualization,
        }
    }

    pub fn probe(&self) -> Result<ProbedSecurityCapabilities, CoreError> {
        let active_keys = self.active_keys.probe().map_err(CoreError::from_provider)?;
        let rollback = self.rollback.probe().map_err(CoreError::from_provider)?;
        let attestation = self.attestation.probe().map_err(CoreError::from_provider)?;
        let virtualization = self
            .virtualization
            .probe()
            .map_err(CoreError::from_provider)?;
        let key_binding = active_keys.resource_binding().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "active-key capability probe omitted its exact resource binding",
            )
        })?;
        let counter_binding = rollback
            .counter_binding()
            .map(|(activation_id, counter, counter_id)| {
                (
                    activation_id.to_string(),
                    counter.clone(),
                    counter_id.to_string(),
                )
            })
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "rollback capability probe omitted its exact activation binding",
                )
            })?;
        let attestation_binding = attestation.evidence_binding().map(
            |(evidence_sha256, challenge_sha256, product_id)| {
                (evidence_sha256, challenge_sha256, product_id.to_string())
            },
        );
        if !matches!(attestation.attestation(), AttestationLevel::None)
            && attestation_binding.is_none()
        {
            return Err(CoreError::new(
                CoreErrorCode::TamperDetected,
                "non-none attestation capability omitted its evidence and challenge binding",
            ));
        }
        let snapshot =
            compose_security_capabilities(active_keys, rollback, attestation, virtualization)?;
        Ok(ProbedSecurityCapabilities {
            snapshot,
            key_binding,
            counter_binding,
            attestation_binding,
        })
    }
}

/// Binds the key capability observation to the exact three handles selected
/// for an activation, instead of trusting unrelated aggregate fields.
pub struct BoundUniformDeviceKeyCapabilityProbe<'a, P: DeviceKeyProvider + ?Sized> {
    provider: &'a P,
    installation_id: &'a str,
    activation_id: &'a str,
    identity: &'a KeyHandle,
    license_binding: &'a KeyHandle,
    state_signing: &'a KeyHandle,
}

impl<'a, P: DeviceKeyProvider + ?Sized> BoundUniformDeviceKeyCapabilityProbe<'a, P> {
    pub fn new(
        provider: &'a P,
        installation_id: &'a str,
        activation_id: &'a str,
        identity: &'a KeyHandle,
        license_binding: &'a KeyHandle,
        state_signing: &'a KeyHandle,
    ) -> Self {
        Self {
            provider,
            installation_id,
            activation_id,
            identity,
            license_binding,
            state_signing,
        }
    }
}

impl<P: DeviceKeyProvider + ?Sized> CapabilityProbe<ActiveKeyCapabilities>
    for BoundUniformDeviceKeyCapabilityProbe<'_, P>
{
    fn probe(&self) -> Result<ActiveKeyCapabilities, ProviderError> {
        if self.identity == self.license_binding
            || self.identity == self.state_signing
            || self.license_binding == self.state_signing
        {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "activation key handles must be pairwise distinct",
            ));
        }
        let expected_identity = self
            .provider
            .open_key(self.installation_id, KeyPurpose::Identity)?;
        let expected_binding = self
            .provider
            .open_key(self.activation_id, KeyPurpose::LicenseBinding)?;
        let expected_state = self
            .provider
            .open_key(self.activation_id, KeyPurpose::StateSigning)?;
        if expected_identity != *self.identity
            || expected_binding != *self.license_binding
            || expected_state != *self.state_signing
        {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "activation key handles do not match their recorded scopes and roles",
            ));
        }

        let report = self.provider.probe_capabilities()?;
        let expected_algorithm = report.key_algorithm;
        let (identity, identity_key_id) =
            self.key_observation(self.identity, report.key_protection)?;
        let (license_binding, binding_key_id) =
            self.key_observation(self.license_binding, report.key_protection)?;
        let (state_signing, state_key_id) =
            self.key_observation(self.state_signing, report.key_protection)?;
        if identity_key_id == binding_key_id
            || identity_key_id == state_key_id
            || binding_key_id == state_key_id
        {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "activation public keys must be pairwise distinct",
            ));
        }
        if [identity, license_binding, state_signing]
            .iter()
            .any(|observation| observation.key_algorithm() != expected_algorithm)
        {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "active key algorithm differs from the device-key capability probe",
            ));
        }
        Ok(
            ActiveKeyCapabilities::new(identity, license_binding, state_signing).bind_to_resources(
                self.installation_id,
                self.activation_id,
                self.identity,
                self.license_binding,
                self.state_signing,
            ),
        )
    }
}

impl<P: DeviceKeyProvider + ?Sized> BoundUniformDeviceKeyCapabilityProbe<'_, P> {
    fn key_observation(
        &self,
        handle: &KeyHandle,
        key_protection: KeyProtection,
    ) -> Result<(KeyCapabilityObservation, String), ProviderError> {
        let public_key = self.provider.public_key(handle)?;
        let key_id = derive_key_id(&public_key).map_err(|error| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                format!(
                    "device-key provider returned an invalid public key: {}",
                    error.detail
                ),
            )
        })?;
        let key_algorithm = match public_key.first() {
            Some(0x01) => KeyAlgorithm::Ed25519,
            Some(0x02) => KeyAlgorithm::P256,
            _ => {
                return Err(ProviderError::permanent(
                    PermanentCode::CorruptSecureStorage,
                    "device-key provider returned an unsupported public-key tag",
                ));
            }
        };
        Ok((
            KeyCapabilityObservation::new(key_protection, key_algorithm),
            key_id,
        ))
    }
}

#[derive(Debug, Default, Clone, Copy)]
pub struct NoAttestationProbe;

impl CapabilityProbe<AttestationCapabilityObservation> for NoAttestationProbe {
    fn probe(&self) -> Result<AttestationCapabilityObservation, ProviderError> {
        Ok(AttestationCapabilityObservation::none())
    }
}

pub struct LocalAttestationCapabilityProbe<'a, P: PlatformAttestation> {
    provider: &'a P,
    challenge: &'a [u8],
    object: &'a AttestationObject,
    policy: &'a AttestationPolicy,
}

impl<'a, P: PlatformAttestation> LocalAttestationCapabilityProbe<'a, P> {
    pub fn new(
        provider: &'a P,
        challenge: &'a [u8],
        object: &'a AttestationObject,
        policy: &'a AttestationPolicy,
    ) -> Self {
        Self {
            provider,
            challenge,
            object,
            policy,
        }
    }
}

impl<P: PlatformAttestation> CapabilityProbe<AttestationCapabilityObservation>
    for LocalAttestationCapabilityProbe<'_, P>
{
    fn probe(&self) -> Result<AttestationCapabilityObservation, ProviderError> {
        if Sha256::digest(self.challenge).as_slice() != self.policy.challenge_sha256 {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "attestation challenge does not match the policy challenge digest",
            ));
        }
        let result = self
            .provider
            .verify_local(self.challenge, self.object, self.policy)?;
        if matches!(result.level, AttestationLevel::VerifiedHardware) {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "local attestation verification cannot claim verified hardware",
            ));
        }
        AttestationCapabilityObservation::new(result.level, result.crl_as_of).map(|observation| {
            observation.bind_to_evidence(
                attestation_object_sha256(self.object),
                self.policy.challenge_sha256,
                self.policy.product_id.clone(),
            )
        })
    }
}

#[derive(Debug, Default, Clone, Copy)]
pub struct UnknownVirtualizationProbe;

impl CapabilityProbe<VirtualizationCapabilityObservation> for UnknownVirtualizationProbe {
    fn probe(&self) -> Result<VirtualizationCapabilityObservation, ProviderError> {
        Ok(VirtualizationCapabilityObservation::new(
            Virtualization::Unknown,
        ))
    }
}

/// Composes one security-capability report from independently-owned probes.
///
/// Provider errors are accepted as part of the boundary so callers cannot
/// turn transient unavailability into a synthetic downgrade. Key protection
/// is the weakest protection observed across Identity, License Binding and
/// State Signing keys. All three keys must use one protocol algorithm.
fn compose_security_capabilities(
    active_keys: ActiveKeyCapabilities,
    rollback: RollbackCapabilityObservation,
    attestation: AttestationCapabilityObservation,
    virtualization: VirtualizationCapabilityObservation,
) -> Result<SecurityCapabilities, CoreError> {
    let key_observations = active_keys.observations();
    let algorithms = key_observations.map(KeyCapabilityObservation::key_algorithm);
    if algorithms
        .iter()
        .any(|algorithm| *algorithm != algorithms[0])
    {
        return Err(CoreError::new(
            CoreErrorCode::TamperDetected,
            "the three active keys use different protocol algorithms",
        ));
    }

    let key_protections = key_observations.map(KeyCapabilityObservation::key_protection);
    let key_protection =
        key_protections[1..]
            .iter()
            .copied()
            .fold(key_protections[0], |weakest, candidate| {
                if key_protection_rank(candidate) < key_protection_rank(weakest) {
                    candidate
                } else {
                    weakest
                }
            });
    let (attestation, attestation_crl_as_of) = attestation.into_parts();

    let capabilities = SecurityCapabilities {
        key_protection,
        rollback_protection: rollback.rollback_protection(),
        attestation,
        virtualization: virtualization.virtualization(),
        key_algorithm: algorithms[0],
        attestation_crl_as_of,
    };
    capabilities.validate().map_err(|error| {
        CoreError::new(
            CoreErrorCode::TamperDetected,
            format!("composed capability snapshot is invalid: {}", error.detail),
        )
    })?;
    Ok(capabilities)
}

fn attestation_object_sha256(object: &AttestationObject) -> [u8; 32] {
    let format_sha256 = Sha256::digest(object.format.as_bytes());
    let evidence_sha256 = Sha256::digest(&object.evidence);
    Sha256::new()
        .chain_update(b"license-core/attestation-object/v1")
        .chain_update(format_sha256)
        .chain_update(evidence_sha256)
        .finalize()
        .into()
}

fn key_protection_rank(protection: KeyProtection) -> u8 {
    match protection {
        KeyProtection::SoftwareOnly => 0,
        KeyProtection::OsProtected => 1,
        KeyProtection::HardwareBacked => 2,
    }
}
