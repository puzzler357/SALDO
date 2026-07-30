#![cfg_attr(not(windows), forbid(unsafe_code))]

#[cfg(windows)]
pub mod cng_keys;
#[cfg(windows)]
pub mod durable_store;
#[cfg(windows)]
pub mod production;

#[cfg(windows)]
pub use cng_keys::WindowsCngKeyProvider;
#[cfg(windows)]
pub use durable_store::WindowsDurableStore;
#[cfg(windows)]
pub use production::{
    WindowsBootSource, WindowsCngKeyRegistry, WindowsProductionCore, WindowsTimeSource,
    WindowsTpmCounterRegistry,
};
use std::collections::BTreeSet;
use std::sync::{Arc, Mutex};

use license_core_platform::{
    CapabilityProbe, CounterHandle, CounterReleaseReceipt, CounterSlot, CreatedCounter,
    IdentifiedProvider, PermanentCode, ProviderError, ProvisionOutcome,
    RollbackCapabilityObservation, RollbackCounterProvider, RollbackCounterSlotFactory,
    RollbackProtection, TransientCode,
};
use zeroize::Zeroizing;

const PROVIDER_ID: &str = "windows-tpm2-nv";
const TPM_ST_NO_SESSIONS: u16 = 0x8001;
const TPM_ST_SESSIONS: u16 = 0x8002;
const TPM_CC_NV_UNDEFINE_SPACE: u32 = 0x0000_0122;
const TPM_CC_NV_DEFINE_SPACE: u32 = 0x0000_012a;
const TPM_CC_NV_INCREMENT: u32 = 0x0000_0134;
const TPM_CC_NV_READ: u32 = 0x0000_014e;
const TPM_CC_NV_READ_PUBLIC: u32 = 0x0000_0169;
const TPM_RH_OWNER: u32 = 0x4000_0001;
const TPM_RS_PW: u32 = 0x4000_0009;
const TPM_ALG_SHA256: u16 = 0x000b;
const TPMA_NV_AUTHWRITE_COUNTER_AUTHREAD: u32 = 0x0004_0014;
const TPM_RC_NV_DEFINED: u32 = 0x0000_014c;
const TPM_RC_HANDLE: u32 = 0x0000_018b;
const TPM_RC_RETRY: u32 = 0x0000_0922;
const TPM_RC_TESTING: u32 = 0x0000_090a;
const TPM_RC_YIELDED: u32 = 0x0000_0908;
const TPM_RC_NV_RATE: u32 = 0x0000_0920;
const TPM_SHA256_AUTH_BYTES: usize = 32;
const TPM_MAX_AUTH_BYTES: usize = 64;

#[derive(Clone)]
pub struct WindowsTpmNvConfig {
    pub nv_index: u32,
    pub owner_authorization: Zeroizing<Vec<u8>>,
    pub index_authorization: Zeroizing<Vec<u8>>,
}

impl std::fmt::Debug for WindowsTpmNvConfig {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("WindowsTpmNvConfig")
            .field("nv_index", &format_args!("0x{:08x}", self.nv_index))
            .field("owner_authorization", &"<redacted>")
            .field("index_authorization", &"<redacted>")
            .finish()
    }
}

#[derive(Debug)]
pub struct WindowsTpmNvCounterProvider {
    config: WindowsTpmNvConfig,
}

impl WindowsTpmNvCounterProvider {
    pub fn new(config: WindowsTpmNvConfig) -> Result<Self, ProviderError> {
        if !(0x0100_0000..=0x01ff_ffff).contains(&config.nv_index) {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "TPM NV index must be in the owner NV-index range",
            ));
        }
        if config.owner_authorization.is_empty() {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "TPM owner authorization must be provisioned before hardware-counter use",
            ));
        }
        if config.owner_authorization.len() > TPM_MAX_AUTH_BYTES {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "TPM owner authorization exceeds TPM2B_AUTH capacity",
            ));
        }
        if config.index_authorization.len() != TPM_SHA256_AUTH_BYTES {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "TPM NV index authorization must be a 32-byte application secret",
            ));
        }
        Ok(Self { config })
    }

    pub fn probe(&self) -> Result<(), ProviderError> {
        let _ = self.read_public()?;
        Ok(())
    }

    fn read_public(&self) -> Result<NvPublic, ProviderError> {
        let mut command = command_header(TPM_ST_NO_SESSIONS, TPM_CC_NV_READ_PUBLIC);
        push_u32(&mut command, self.config.nv_index);
        finish_command(&mut command)?;
        let response = submit(&command)?;
        parse_nv_public(&response, self.config.nv_index)
    }

    fn handle(&self, activation_id: &str, counter_id: &str) -> CounterHandle {
        CounterHandle::from_provider(
            PROVIDER_ID,
            format!("{activation_id}|{:08x}|{counter_id}", self.config.nv_index),
        )
    }

    fn validate_handle<'a>(&self, handle: &'a CounterHandle) -> Result<&'a str, ProviderError> {
        if handle.provider() != PROVIDER_ID {
            return Err(ProviderError::permanent(
                PermanentCode::CounterMissing,
                "counter handle belongs to another provider",
            ));
        }
        let mut parts = handle.opaque_id().split('|');
        let activation_id = parts.next();
        let index = parts.next();
        let counter_id = parts.next();
        if parts.next().is_some()
            || activation_id.is_none_or(str::is_empty)
            || index != Some(&format!("{:08x}", self.config.nv_index))
            || counter_id.is_none_or(str::is_empty)
        {
            return Err(ProviderError::permanent(
                PermanentCode::CounterMissing,
                "malformed TPM counter handle",
            ));
        }
        counter_id.ok_or_else(|| {
            ProviderError::permanent(PermanentCode::CounterMissing, "missing TPM counter ID")
        })
    }
}

pub struct WindowsTpmRollbackCapabilityProbe<'a> {
    provider: &'a WindowsTpmNvCounterProvider,
    activation_id: &'a str,
    counter_id: &'a str,
    counter: &'a CounterHandle,
}

impl<'a> WindowsTpmRollbackCapabilityProbe<'a> {
    pub fn new(
        provider: &'a WindowsTpmNvCounterProvider,
        activation_id: &'a str,
        counter_id: &'a str,
        counter: &'a CounterHandle,
    ) -> Self {
        Self {
            provider,
            activation_id,
            counter_id,
            counter,
        }
    }
}

impl CapabilityProbe<RollbackCapabilityObservation> for WindowsTpmRollbackCapabilityProbe<'_> {
    fn probe(&self) -> Result<RollbackCapabilityObservation, ProviderError> {
        let reopened = self
            .provider
            .open_counter(self.activation_id, self.counter_id)?;
        if reopened != *self.counter {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "TPM counter handle does not match the recorded activation context",
            ));
        }
        let counter_id = self.provider.counter_id(self.counter)?;
        if counter_id != self.counter_id {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "TPM counter ID does not match the recorded activation context",
            ));
        }
        let _ = self.provider.read(self.counter)?;
        Ok(
            RollbackCapabilityObservation::new(RollbackProtection::HardwareCounter)
                .bind_to_counter(self.activation_id, self.counter, counter_id),
        )
    }
}

impl RollbackCounterProvider for WindowsTpmNvCounterProvider {
    fn create_counter(&self, activation_id: &str) -> Result<CreatedCounter, ProviderError> {
        if activation_id.is_empty() {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "activation_id must not be empty",
            ));
        }
        let mut command = command_header(TPM_ST_SESSIONS, TPM_CC_NV_DEFINE_SPACE);
        push_u32(&mut command, TPM_RH_OWNER);
        push_password_session(&mut command, &self.config.owner_authorization)?;
        push_tpm2b(&mut command, &self.config.index_authorization)?;

        let mut public = Vec::new();
        push_u32(&mut public, self.config.nv_index);
        push_u16(&mut public, TPM_ALG_SHA256);
        push_u32(&mut public, TPMA_NV_AUTHWRITE_COUNTER_AUTHREAD);
        push_u16(&mut public, 0);
        push_u16(&mut public, 8);
        push_tpm2b(&mut command, &public)?;
        finish_command(&mut command)?;
        submit(&command).map_err(|error| map_create_error(error, TPM_RC_NV_DEFINED))?;

        let public = self.read_public()?;
        let counter_id = public.counter_id();
        Ok(CreatedCounter {
            handle: self.handle(activation_id, &counter_id),
            counter_id,
        })
    }

    fn open_counter(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterHandle, ProviderError> {
        let actual = self.read_public()?.counter_id();
        if actual != counter_id {
            return Err(ProviderError::permanent(
                PermanentCode::CounterReset,
                "TPM NV public name differs from activation metadata",
            ));
        }
        Ok(self.handle(activation_id, counter_id))
    }

    fn discover_counter(&self, counter_id: &str) -> Result<Option<CounterHandle>, ProviderError> {
        let Some(public) = self.read_public_if_defined()? else {
            return Ok(None);
        };
        if public.counter_id() != counter_id {
            return Ok(None);
        }
        // The TPM NV index is not keyed by activation_id, so discovery by
        // counter_id alone cannot recover the activation binding. The handle
        // carries an empty activation_id; the caller must reconcile this with
        // durable metadata.
        Ok(Some(self.handle("", counter_id)))
    }

    fn counter_id(&self, handle: &CounterHandle) -> Result<String, ProviderError> {
        let expected = self.validate_handle(handle)?;
        let actual = self.read_public()?.counter_id();
        if actual != expected {
            return Err(ProviderError::permanent(
                PermanentCode::CounterReset,
                "TPM NV public name changed",
            ));
        }
        Ok(actual)
    }

    fn read(&self, handle: &CounterHandle) -> Result<u64, ProviderError> {
        let _ = self.counter_id(handle)?;
        let mut command = command_header(TPM_ST_SESSIONS, TPM_CC_NV_READ);
        push_u32(&mut command, self.config.nv_index);
        push_u32(&mut command, self.config.nv_index);
        push_password_session(&mut command, &self.config.index_authorization)?;
        push_u16(&mut command, 8);
        push_u16(&mut command, 0);
        finish_command(&mut command)?;
        let response = submit(&command)?;
        parse_counter_value(&response)
    }

    fn increment_once(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        let _ = self.counter_id(handle)?;
        if self.read(handle)? == u64::MAX {
            return Err(ProviderError::permanent(
                PermanentCode::CounterExhausted,
                "TPM NV counter is exhausted",
            ));
        }
        let mut command = command_header(TPM_ST_SESSIONS, TPM_CC_NV_INCREMENT);
        push_u32(&mut command, self.config.nv_index);
        push_u32(&mut command, self.config.nv_index);
        push_password_session(&mut command, &self.config.index_authorization)?;
        finish_command(&mut command)?;
        submit(&command)?;
        Ok(())
    }

    fn destroy_counter(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        let _ = self.counter_id(handle)?;
        let mut command = command_header(TPM_ST_SESSIONS, TPM_CC_NV_UNDEFINE_SPACE);
        push_u32(&mut command, TPM_RH_OWNER);
        push_u32(&mut command, self.config.nv_index);
        push_password_session(&mut command, &self.config.owner_authorization)?;
        finish_command(&mut command)?;
        submit(&command)?;
        Ok(())
    }
}

impl IdentifiedProvider for WindowsTpmNvCounterProvider {
    fn provider_id(&self) -> &str {
        PROVIDER_ID
    }
}

impl WindowsTpmNvCounterProvider {
    /// Reads the NV public area without failing when the index is undefined.
    fn read_public_if_defined(&self) -> Result<Option<NvPublic>, ProviderError> {
        match self.read_public() {
            Ok(public) => Ok(Some(public)),
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterMissing,
                ..
            }) => Ok(None),
            Err(other) => Err(other),
        }
    }
}

/// Allocates activation-scoped TPM NV counters from a fixed index pool.
///
/// A single `WindowsTpmNvCounterProvider` owns exactly one NV index, so it
/// cannot stage a second activation while the committed activation is still
/// authoritative. The factory holds a small pool instead — reactivation needs at
/// most one committed, one retired and one staged slot at a time.
///
/// Selection rules, in order:
///
/// 1. indices named by [`RollbackCounterSlotFactory::reserve_slots`] are never
///    handed out, so committed and retired counters are safe;
/// 2. an already-defined unreserved index is adopted rather than leaked. Such an
///    index can only come from an interrupted staging attempt, which never
///    incremented, and the core independently rejects any slot that does not
///    read generation `0`;
/// 3. otherwise the first undefined index is defined.
pub struct WindowsTpmNvSlotFactory {
    pool: Vec<Arc<WindowsTpmNvCounterProvider>>,
    reserved: Mutex<BTreeSet<u32>>,
}

impl std::fmt::Debug for WindowsTpmNvSlotFactory {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("WindowsTpmNvSlotFactory")
            .field("pool_size", &self.pool.len())
            .finish_non_exhaustive()
    }
}

impl WindowsTpmNvSlotFactory {
    /// Builds the factory from at least two distinct NV index configurations.
    pub fn new(configs: Vec<WindowsTpmNvConfig>) -> Result<Self, ProviderError> {
        if configs.len() < 2 {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "TPM slot pool needs at least two NV indices to stage a reactivation",
            ));
        }
        let mut seen = BTreeSet::new();
        for config in &configs {
            if !seen.insert(config.nv_index) {
                return Err(ProviderError::permanent(
                    PermanentCode::Unsupported,
                    "TPM slot pool contains a duplicate NV index",
                ));
            }
        }
        let pool = configs
            .into_iter()
            .map(|config| WindowsTpmNvCounterProvider::new(config).map(Arc::new))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self {
            pool,
            reserved: Mutex::new(BTreeSet::new()),
        })
    }

    fn reserved_indices(&self) -> Result<BTreeSet<u32>, ProviderError> {
        self.reserved
            .lock()
            .map(|reserved| reserved.clone())
            .map_err(|_| {
                ProviderError::permanent(
                    PermanentCode::CorruptSecureStorage,
                    "TPM slot reservation mutex poisoned",
                )
            })
    }

    fn slot(
        &self,
        provider: &Arc<WindowsTpmNvCounterProvider>,
        activation_id: &str,
        counter_id: &str,
        outcome: ProvisionOutcome,
    ) -> CounterSlot {
        CounterSlot::new(
            PROVIDER_ID,
            Arc::clone(provider) as Arc<dyn RollbackCounterProvider>,
            provider.handle(activation_id, counter_id),
            counter_id,
            outcome,
        )
    }

    fn provider_for(
        &self,
        counter_id: &str,
    ) -> Result<&Arc<WindowsTpmNvCounterProvider>, ProviderError> {
        let index = nv_index_from_counter_id(counter_id)?;
        self.pool
            .iter()
            .find(|provider| provider.config.nv_index == index)
            .ok_or_else(|| {
                ProviderError::permanent(
                    PermanentCode::CounterMissing,
                    "counter_id names an NV index outside the configured pool",
                )
            })
    }
}

impl IdentifiedProvider for WindowsTpmNvSlotFactory {
    fn provider_id(&self) -> &str {
        PROVIDER_ID
    }
}

impl RollbackCounterSlotFactory for WindowsTpmNvSlotFactory {
    fn rollback_protection(&self) -> RollbackProtection {
        RollbackProtection::HardwareCounter
    }

    fn reserve_slots(&self, counter_ids: &[&str]) -> Result<(), ProviderError> {
        let mut indices = BTreeSet::new();
        for counter_id in counter_ids {
            indices.insert(nv_index_from_counter_id(counter_id)?);
        }
        let mut reserved = self.reserved.lock().map_err(|_| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "TPM slot reservation mutex poisoned",
            )
        })?;
        *reserved = indices;
        Ok(())
    }

    fn provision_slot(&self, activation_id: &str) -> Result<CounterSlot, ProviderError> {
        if activation_id.is_empty() || activation_id.contains('|') {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "activation_id is invalid",
            ));
        }
        let reserved = self.reserved_indices()?;
        let available: Vec<&Arc<WindowsTpmNvCounterProvider>> = self
            .pool
            .iter()
            .filter(|provider| !reserved.contains(&provider.config.nv_index))
            .collect();
        if available.is_empty() {
            return Err(ProviderError::permanent(
                PermanentCode::CounterAlreadyExists,
                "every pooled TPM NV index is reserved by durable activation metadata",
            ));
        }

        let mut undefined = None;
        for provider in &available {
            match provider.read_public_if_defined()? {
                Some(public) => {
                    let counter_id = public.counter_id();
                    return Ok(self.slot(
                        provider,
                        activation_id,
                        &counter_id,
                        ProvisionOutcome::Discovered,
                    ));
                }
                None if undefined.is_none() => undefined = Some(*provider),
                None => {}
            }
        }

        let provider = undefined.ok_or_else(|| {
            ProviderError::permanent(
                PermanentCode::CounterAlreadyExists,
                "no pooled TPM NV index is available for a staged activation",
            )
        })?;
        let created = provider.create_counter(activation_id)?;
        Ok(self.slot(
            provider,
            activation_id,
            &created.counter_id,
            ProvisionOutcome::Created,
        ))
    }

    fn discover_slot(&self, activation_id: &str) -> Result<Option<CounterSlot>, ProviderError> {
        if activation_id.is_empty() || activation_id.contains('|') {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "activation_id is invalid",
            ));
        }
        let reserved = self.reserved_indices()?;
        for provider in &self.pool {
            if reserved.contains(&provider.config.nv_index) {
                continue;
            }
            let Some(public) = provider.read_public_if_defined()? else {
                continue;
            };
            let counter_id = public.counter_id();
            return Ok(Some(self.slot(
                provider,
                activation_id,
                &counter_id,
                ProvisionOutcome::Discovered,
            )));
        }
        Ok(None)
    }

    fn open_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterSlot, ProviderError> {
        let provider = self.provider_for(counter_id)?;
        provider.open_counter(activation_id, counter_id)?;
        Ok(self.slot(
            provider,
            activation_id,
            counter_id,
            ProvisionOutcome::Discovered,
        ))
    }

    fn release_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterReleaseReceipt, ProviderError> {
        let provider = self.provider_for(counter_id)?;
        match provider.open_counter(activation_id, counter_id) {
            Ok(handle) => provider.destroy_counter(&handle)?,
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterMissing | PermanentCode::CounterReset,
                ..
            }) => {}
            Err(other) => return Err(other),
        }
        CounterReleaseReceipt::from_absence_probe(
            PROVIDER_ID,
            activation_id,
            counter_id,
            provider
                .open_counter(activation_id, counter_id)
                .map_err(reset_is_absence),
        )
    }
}

/// A redefined index no longer carries the released counter's name, which is
/// the same observable fact as an undefined index.
fn reset_is_absence(error: ProviderError) -> ProviderError {
    match error {
        ProviderError::Permanent {
            code: PermanentCode::CounterReset,
            detail,
        } => ProviderError::permanent(PermanentCode::CounterMissing, detail),
        other => other,
    }
}

fn nv_index_from_counter_id(counter_id: &str) -> Result<u32, ProviderError> {
    let mut parts = counter_id.split(':');
    let prefix = parts.next();
    let index = parts.next();
    let name = parts.next();
    if prefix != Some("tpm-nv") || parts.next().is_some() || name.is_none_or(str::is_empty) {
        return Err(ProviderError::permanent(
            PermanentCode::CounterMissing,
            "counter_id is not a TPM NV locator",
        ));
    }
    let index = index.ok_or_else(|| {
        ProviderError::permanent(
            PermanentCode::CounterMissing,
            "counter_id has no TPM NV index",
        )
    })?;
    if index.len() != 8 {
        return Err(ProviderError::permanent(
            PermanentCode::CounterMissing,
            "counter_id NV index is not eight hex digits",
        ));
    }
    u32::from_str_radix(index, 16).map_err(|_| {
        ProviderError::permanent(
            PermanentCode::CounterMissing,
            "counter_id NV index is not hexadecimal",
        )
    })
}

#[derive(Debug)]
struct NvPublic {
    name: Vec<u8>,
}

impl NvPublic {
    fn counter_id(&self) -> String {
        format!(
            "tpm-nv:{:08x}:{}",
            u32::from_be_bytes([self.name[0], self.name[1], self.name[2], self.name[3]]),
            hex(&self.name[4..])
        )
    }
}

fn command_header(tag: u16, command_code: u32) -> Vec<u8> {
    let mut command = Vec::with_capacity(128);
    push_u16(&mut command, tag);
    push_u32(&mut command, 0);
    push_u32(&mut command, command_code);
    command
}

fn finish_command(command: &mut [u8]) -> Result<(), ProviderError> {
    let size = u32::try_from(command.len()).map_err(|_| {
        ProviderError::permanent(PermanentCode::Unsupported, "TPM command is too large")
    })?;
    command[2..6].copy_from_slice(&size.to_be_bytes());
    Ok(())
}

fn push_password_session(command: &mut Vec<u8>, authorization: &[u8]) -> Result<(), ProviderError> {
    let auth_len = u16::try_from(authorization.len()).map_err(|_| {
        ProviderError::permanent(PermanentCode::Unsupported, "TPM authorization is too large")
    })?;
    let session_size = 4_u32
        .checked_add(2)
        .and_then(|value| value.checked_add(1))
        .and_then(|value| value.checked_add(2))
        .and_then(|value| value.checked_add(u32::from(auth_len)))
        .ok_or_else(|| {
            ProviderError::permanent(PermanentCode::Unsupported, "TPM auth area overflow")
        })?;
    push_u32(command, session_size);
    push_u32(command, TPM_RS_PW);
    push_u16(command, 0);
    command.push(0);
    push_u16(command, auth_len);
    command.extend_from_slice(authorization);
    Ok(())
}

fn push_tpm2b(command: &mut Vec<u8>, bytes: &[u8]) -> Result<(), ProviderError> {
    let length = u16::try_from(bytes.len()).map_err(|_| {
        ProviderError::permanent(PermanentCode::Unsupported, "TPM2B value is too large")
    })?;
    push_u16(command, length);
    command.extend_from_slice(bytes);
    Ok(())
}

fn parse_nv_public(response: &[u8], expected_index: u32) -> Result<NvPublic, ProviderError> {
    let public_length = usize::from(read_u16(response, 10)?);
    let public_start: usize = 12;
    let public_end = public_start.checked_add(public_length).ok_or_else(|| {
        ProviderError::permanent(PermanentCode::CorruptSecureStorage, "TPM response overflow")
    })?;
    let public = response.get(public_start..public_end).ok_or_else(|| {
        ProviderError::permanent(
            PermanentCode::CorruptSecureStorage,
            "truncated TPM NV public area",
        )
    })?;
    if public.len() < 14
        || read_u32(public, 0)? != expected_index
        || read_u16(public, 4)? != TPM_ALG_SHA256
        || read_u32(public, 6)? & TPMA_NV_AUTHWRITE_COUNTER_AUTHREAD
            != TPMA_NV_AUTHWRITE_COUNTER_AUTHREAD
        || read_u16(public, public.len() - 2)? != 8
    {
        return Err(ProviderError::permanent(
            PermanentCode::CounterReset,
            "TPM NV public area is not the expected SHA-256 counter",
        ));
    }
    let name_length = usize::from(read_u16(response, public_end)?);
    let name_start = public_end + 2;
    let name_end = name_start.checked_add(name_length).ok_or_else(|| {
        ProviderError::permanent(PermanentCode::CorruptSecureStorage, "TPM name overflow")
    })?;
    let name = response.get(name_start..name_end).ok_or_else(|| {
        ProviderError::permanent(PermanentCode::CorruptSecureStorage, "truncated TPM NV name")
    })?;
    if name.len() != 34 || read_u16(name, 0)? != TPM_ALG_SHA256 {
        return Err(ProviderError::permanent(
            PermanentCode::CounterReset,
            "TPM NV name is not an SHA-256 name",
        ));
    }
    let mut stable_name = expected_index.to_be_bytes().to_vec();
    stable_name.extend_from_slice(name);
    Ok(NvPublic { name: stable_name })
}

fn parse_counter_value(response: &[u8]) -> Result<u64, ProviderError> {
    if response.len() < 24 {
        return Err(ProviderError::permanent(
            PermanentCode::CorruptSecureStorage,
            "truncated TPM NV read response",
        ));
    }
    let parameter_size = usize::try_from(read_u32(response, 10)?).map_err(|_| {
        ProviderError::permanent(PermanentCode::CorruptSecureStorage, "TPM size overflow")
    })?;
    if parameter_size != 10 || read_u16(response, 14)? != 8 {
        return Err(ProviderError::permanent(
            PermanentCode::CounterReset,
            "TPM NV counter has unexpected data size",
        ));
    }
    let bytes: [u8; 8] = response
        .get(16..24)
        .and_then(|value| value.try_into().ok())
        .ok_or_else(|| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "truncated TPM counter value",
            )
        })?;
    Ok(u64::from_be_bytes(bytes))
}

fn read_u16(bytes: &[u8], offset: usize) -> Result<u16, ProviderError> {
    let value: [u8; 2] = bytes
        .get(offset..offset.saturating_add(2))
        .and_then(|value| value.try_into().ok())
        .ok_or_else(|| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "truncated TPM u16 field",
            )
        })?;
    Ok(u16::from_be_bytes(value))
}

fn read_u32(bytes: &[u8], offset: usize) -> Result<u32, ProviderError> {
    let value: [u8; 4] = bytes
        .get(offset..offset.saturating_add(4))
        .and_then(|value| value.try_into().ok())
        .ok_or_else(|| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "truncated TPM u32 field",
            )
        })?;
    Ok(u32::from_be_bytes(value))
}

fn push_u16(bytes: &mut Vec<u8>, value: u16) {
    bytes.extend_from_slice(&value.to_be_bytes());
}

fn push_u32(bytes: &mut Vec<u8>, value: u32) {
    bytes.extend_from_slice(&value.to_be_bytes());
}

fn hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push(char::from(HEX[usize::from(byte >> 4)]));
        output.push(char::from(HEX[usize::from(byte & 0x0f)]));
    }
    output
}

fn map_create_error(error: ProviderError, already_exists: u32) -> ProviderError {
    match error {
        ProviderError::Permanent { detail, .. }
            if detail.contains(&format!("0x{already_exists:08x}")) =>
        {
            ProviderError::permanent(PermanentCode::CounterAlreadyExists, detail)
        }
        other => other,
    }
}

fn response_error(code: u32) -> ProviderError {
    let normalized = code & 0x0fff;
    if [TPM_RC_RETRY, TPM_RC_TESTING, TPM_RC_YIELDED, TPM_RC_NV_RATE].contains(&code) {
        ProviderError::transient(
            TransientCode::TpmBusy,
            format!("TPM returned transient response 0x{code:08x}"),
        )
    } else if normalized == TPM_RC_HANDLE {
        ProviderError::permanent(
            PermanentCode::CounterMissing,
            format!("TPM NV index is missing (0x{code:08x})"),
        )
    } else {
        ProviderError::permanent(
            PermanentCode::Unsupported,
            format!("TPM command failed with response 0x{code:08x}"),
        )
    }
}

#[cfg(windows)]
fn submit(command: &[u8]) -> Result<Vec<u8>, ProviderError> {
    windows_tbs::submit(command)
}

#[cfg(not(windows))]
fn submit(_command: &[u8]) -> Result<Vec<u8>, ProviderError> {
    Err(ProviderError::permanent(
        PermanentCode::Unsupported,
        "Windows TBS provider is only available on Windows",
    ))
}

#[cfg(windows)]
mod windows_tbs {
    use super::{read_u32, response_error, PermanentCode, ProviderError};

    type TbsContext = usize;
    const TBS_SUCCESS: u32 = 0;
    const TBS_CONTEXT_VERSION_TWO: u32 = 2;
    const TBS_COMMAND_LOCALITY_ZERO: u32 = 0;
    const TBS_COMMAND_PRIORITY_NORMAL: u32 = 200;

    #[repr(C)]
    struct TbsContextParams2 {
        version: u32,
        flags: u32,
    }

    #[link(name = "tbs")]
    extern "system" {
        fn Tbsi_Context_Create(
            context_params: *const TbsContextParams2,
            context: *mut TbsContext,
        ) -> u32;
        fn Tbsip_Context_Close(context: TbsContext) -> u32;
        fn Tbsip_Submit_Command(
            context: TbsContext,
            locality: u32,
            priority: u32,
            command: *const u8,
            command_size: u32,
            result: *mut u8,
            result_size: *mut u32,
        ) -> u32;
    }

    struct Context(TbsContext);

    impl Drop for Context {
        fn drop(&mut self) {
            // SAFETY: handle was created by Tbsi_Context_Create and is closed once here.
            let _ = unsafe { Tbsip_Context_Close(self.0) };
        }
    }

    pub(super) fn submit(command: &[u8]) -> Result<Vec<u8>, ProviderError> {
        let command_size = u32::try_from(command.len()).map_err(|_| {
            ProviderError::permanent(PermanentCode::Unsupported, "TPM command is too large")
        })?;
        let params = TbsContextParams2 {
            version: TBS_CONTEXT_VERSION_TWO,
            flags: 1,
        };
        let mut raw_context = 0;
        // SAFETY: pointers refer to initialized stack values for the duration of the call.
        let status = unsafe { Tbsi_Context_Create(&params, &mut raw_context) };
        if status != TBS_SUCCESS {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                format!("TBS context creation failed with 0x{status:08x}"),
            ));
        }
        let context = Context(raw_context);
        let mut response = vec![0_u8; 4096];
        let mut response_size = u32::try_from(response.len()).map_err(|_| {
            ProviderError::permanent(PermanentCode::Unsupported, "TPM response buffer overflow")
        })?;
        // SAFETY: context is valid; command/response pointers and lengths describe live buffers.
        let status = unsafe {
            Tbsip_Submit_Command(
                context.0,
                TBS_COMMAND_LOCALITY_ZERO,
                TBS_COMMAND_PRIORITY_NORMAL,
                command.as_ptr(),
                command_size,
                response.as_mut_ptr(),
                &mut response_size,
            )
        };
        if status != TBS_SUCCESS {
            return Err(ProviderError::transient(
                license_core_platform::TransientCode::TemporaryIo,
                format!("TBS submit failed with 0x{status:08x}"),
            ));
        }
        let length = usize::try_from(response_size).map_err(|_| {
            ProviderError::permanent(PermanentCode::CorruptSecureStorage, "TPM response overflow")
        })?;
        response.truncate(length);
        if response.len() < 10 {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "TPM response header is truncated",
            ));
        }
        let declared_size = usize::try_from(read_u32(&response, 2)?).map_err(|_| {
            ProviderError::permanent(PermanentCode::CorruptSecureStorage, "TPM size overflow")
        })?;
        if declared_size != response.len() {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "TPM response size mismatch",
            ));
        }
        let response_code = read_u32(&response, 6)?;
        if response_code != 0 {
            return Err(response_error(response_code));
        }
        Ok(response)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pooled_config(nv_index: u32) -> WindowsTpmNvConfig {
        WindowsTpmNvConfig {
            nv_index,
            owner_authorization: Zeroizing::new(vec![7]),
            index_authorization: Zeroizing::new(vec![7; TPM_SHA256_AUTH_BYTES]),
        }
    }

    #[test]
    fn slot_pool_requires_two_distinct_owner_indices() {
        assert!(matches!(
            WindowsTpmNvSlotFactory::new(vec![pooled_config(0x0100_0010)]),
            Err(ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            })
        ));
        assert!(matches!(
            WindowsTpmNvSlotFactory::new(vec![
                pooled_config(0x0100_0010),
                pooled_config(0x0100_0010),
            ]),
            Err(ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            })
        ));
        assert!(matches!(
            WindowsTpmNvSlotFactory::new(vec![pooled_config(7), pooled_config(0x0100_0011)]),
            Err(ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            })
        ));
        WindowsTpmNvSlotFactory::new(vec![pooled_config(0x0100_0010), pooled_config(0x0100_0011)])
            .expect("two distinct owner NV indices");
    }

    #[test]
    fn counter_locators_resolve_only_to_pooled_indices() {
        assert_eq!(
            nv_index_from_counter_id("tpm-nv:01000010:abcd").expect("valid locator"),
            0x0100_0010
        );
        for malformed in [
            "tpm-nv:01000010",
            "tpm-nv:01000010:",
            "tpm-nv:1000010:abcd",
            "tpm-nv:0100001g:abcd",
            "dpapi:01000010:abcd",
            "tpm-nv:01000010:abcd:extra",
            "",
        ] {
            assert!(
                nv_index_from_counter_id(malformed).is_err(),
                "accepted malformed locator {malformed:?}"
            );
        }

        let factory = WindowsTpmNvSlotFactory::new(vec![
            pooled_config(0x0100_0010),
            pooled_config(0x0100_0011),
        ])
        .expect("pool");
        assert!(factory.provider_for("tpm-nv:01000010:abcd").is_ok());
        assert!(matches!(
            factory.provider_for("tpm-nv:01000099:abcd"),
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterMissing,
                ..
            })
        ));
    }

    #[test]
    fn a_fully_reserved_pool_refuses_to_stage_another_activation() {
        let factory = WindowsTpmNvSlotFactory::new(vec![
            pooled_config(0x0100_0010),
            pooled_config(0x0100_0011),
        ])
        .expect("pool");
        factory
            .reserve_slots(&["tpm-nv:01000010:aa", "tpm-nv:01000011:bb"])
            .expect("reserve both indices");
        assert!(matches!(
            factory.provision_slot("550e8400-e29b-41d4-a716-446655440000"),
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterAlreadyExists,
                ..
            })
        ));

        // Reservations are replaced wholesale, never accumulated.
        factory
            .reserve_slots(&["tpm-nv:01000010:aa"])
            .expect("reserve one index");
        assert_eq!(
            factory.reserved_indices().expect("reservations"),
            BTreeSet::from([0x0100_0010])
        );

        // A malformed locator must not silently clear the reservation set.
        assert!(factory.reserve_slots(&["not-a-locator"]).is_err());
        assert_eq!(
            factory.reserved_indices().expect("reservations"),
            BTreeSet::from([0x0100_0010])
        );
    }

    #[test]
    fn slot_provisioning_rejects_activation_ids_that_break_handle_framing() {
        let factory = WindowsTpmNvSlotFactory::new(vec![
            pooled_config(0x0100_0010),
            pooled_config(0x0100_0011),
        ])
        .expect("pool");
        for invalid in ["", "a|b"] {
            assert!(matches!(
                factory.provision_slot(invalid),
                Err(ProviderError::Permanent {
                    code: PermanentCode::Unsupported,
                    ..
                })
            ));
        }
    }

    #[test]
    fn rejects_non_owner_nv_index() {
        let result = WindowsTpmNvCounterProvider::new(WindowsTpmNvConfig {
            nv_index: 7,
            owner_authorization: Zeroizing::new(vec![7]),
            index_authorization: Zeroizing::new(vec![7; TPM_SHA256_AUTH_BYTES]),
        });
        assert!(matches!(
            result,
            Err(ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            })
        ));
    }

    #[test]
    fn rejects_unprotected_nv_authorization_profiles() {
        let empty_owner = WindowsTpmNvCounterProvider::new(WindowsTpmNvConfig {
            nv_index: 0x01c1_0100,
            owner_authorization: Zeroizing::new(vec![]),
            index_authorization: Zeroizing::new(vec![7; TPM_SHA256_AUTH_BYTES]),
        });
        assert!(matches!(
            empty_owner,
            Err(ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            })
        ));

        let empty_index = WindowsTpmNvCounterProvider::new(WindowsTpmNvConfig {
            nv_index: 0x01c1_0100,
            owner_authorization: Zeroizing::new(vec![7]),
            index_authorization: Zeroizing::new(vec![]),
        });
        assert!(matches!(
            empty_index,
            Err(ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            })
        ));

        for invalid_length in [TPM_SHA256_AUTH_BYTES - 1, TPM_SHA256_AUTH_BYTES + 1] {
            let invalid_index = WindowsTpmNvCounterProvider::new(WindowsTpmNvConfig {
                nv_index: 0x01c1_0100,
                owner_authorization: Zeroizing::new(vec![7]),
                index_authorization: Zeroizing::new(vec![7; invalid_length]),
            });
            assert!(matches!(
                invalid_index,
                Err(ProviderError::Permanent {
                    code: PermanentCode::Unsupported,
                    ..
                })
            ));
        }

        let oversized_owner = WindowsTpmNvCounterProvider::new(WindowsTpmNvConfig {
            nv_index: 0x01c1_0100,
            owner_authorization: Zeroizing::new(vec![7; TPM_MAX_AUTH_BYTES + 1]),
            index_authorization: Zeroizing::new(vec![7; TPM_SHA256_AUTH_BYTES]),
        });
        assert!(matches!(
            oversized_owner,
            Err(ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            })
        ));
    }

    #[test]
    fn parsers_fail_closed_on_malformed_responses() {
        assert!(parse_nv_public(&[0; 8], 0x01c1_0100).is_err());
        assert!(parse_counter_value(&[0; 8]).is_err());
    }
}
