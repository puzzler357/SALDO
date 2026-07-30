use license_core_platform::{
    AttestationObject, CounterHandle, DeviceKeyProvider, KeyHandle, SecurityCapabilities,
};
use license_protocol::{
    assemble_signed, canonicalize, derive_device_id, encode_padded_base64,
    ActivationRequestPayload, AttestationEnvelope, RenewalRequestPayload, SignatureAlgorithm,
    StatePayload, TaggedPublicKey, Validate,
};
use sha2::{Digest, Sha256};

use crate::{
    capabilities::ActivationCapabilityContext, CheckpointPlan, CoreError, CoreErrorCode,
    OfflineVerifier, ProbedSecurityCapabilities, RevisionMode, VerifiedPolicy,
};

const ACTIVATION_CHALLENGE_DOMAIN: &[u8] = b"license-core/activation/v1";

#[derive(Debug, Clone)]
pub struct ActivationRequestInput<'a> {
    pub request_id: &'a str,
    pub installation_id: &'a str,
    pub activation_id: &'a str,
    pub product_id: &'a str,
    pub created_at: &'a str,
    pub identity_key: &'a KeyHandle,
    pub binding_key: &'a KeyHandle,
    pub state_signing_key: &'a KeyHandle,
    pub counter: &'a CounterHandle,
    pub counter_id: &'a str,
    pub capabilities: &'a ProbedSecurityCapabilities,
    pub attestation: Option<AttestationObject>,
}

#[derive(Debug, Clone)]
pub struct RenewalRequestInput<'a> {
    pub request_id: &'a str,
    pub product_id: &'a str,
    pub license_id: &'a str,
    pub current_license_revision: u64,
    pub device_id: &'a str,
    pub requested_at: &'a str,
    pub binding_key: &'a KeyHandle,
}

pub fn activation_challenge(request_id: &str, product_id: &str) -> [u8; 32] {
    Sha256::new()
        .chain_update(ACTIVATION_CHALLENGE_DOMAIN)
        .chain_update(request_id.as_bytes())
        .chain_update(product_id.as_bytes())
        .finalize()
        .into()
}

pub fn create_activation_request<P: DeviceKeyProvider + ?Sized>(
    provider: &P,
    input: ActivationRequestInput<'_>,
) -> Result<Vec<u8>, CoreError> {
    let request_challenge = activation_challenge(input.request_id, input.product_id);
    if !input
        .capabilities
        .matches_activation_context(ActivationCapabilityContext {
            installation_id: input.installation_id,
            activation_id: input.activation_id,
            identity: input.identity_key,
            license_binding: input.binding_key,
            state_signing: input.state_signing_key,
            counter: input.counter,
            counter_id: input.counter_id,
            request_challenge: &request_challenge,
            product_id: input.product_id,
            attestation: input.attestation.as_ref(),
        })
    {
        return Err(CoreError::new(
            CoreErrorCode::TamperDetected,
            "probed capabilities are bound to different activation resources",
        ));
    }
    let identity_public_key = provider
        .public_key(input.identity_key)
        .map_err(CoreError::from_provider)?;
    let binding_public_key = provider
        .public_key(input.binding_key)
        .map_err(CoreError::from_provider)?;
    let state_signing_public_key = provider
        .public_key(input.state_signing_key)
        .map_err(CoreError::from_provider)?;
    let device_id = derive_device_id(&identity_public_key).map_err(protocol_error)?;
    let signature_algorithm = signature_algorithm(&binding_public_key)?;
    let payload = ActivationRequestPayload {
        request_version: license_protocol::REQUEST_VERSION,
        request_id: input.request_id.to_owned(),
        activation_id: input.activation_id.to_owned(),
        product_id: input.product_id.to_owned(),
        device_id,
        identity_public_key: tagged_key(identity_public_key),
        device_public_key: tagged_key(binding_public_key),
        state_signing_public_key: tagged_key(state_signing_public_key),
        capabilities: input.capabilities.snapshot().clone(),
        attestation: input.attestation.map(|object| AttestationEnvelope {
            format: object.format,
            evidence_base64: encode_padded_base64(&object.evidence),
        }),
        created_at: input.created_at.to_owned(),
        signature_algorithm,
    };
    sign_request(provider, input.binding_key, &payload)
}

pub fn create_renewal_request<P: DeviceKeyProvider + ?Sized>(
    provider: &P,
    input: RenewalRequestInput<'_>,
) -> Result<Vec<u8>, CoreError> {
    let binding_public_key = provider
        .public_key(input.binding_key)
        .map_err(CoreError::from_provider)?;
    let payload = RenewalRequestPayload {
        request_version: license_protocol::REQUEST_VERSION,
        request_id: input.request_id.to_owned(),
        product_id: input.product_id.to_owned(),
        license_id: input.license_id.to_owned(),
        current_license_revision: input.current_license_revision,
        device_id: input.device_id.to_owned(),
        device_public_key: tagged_key(binding_public_key.clone()),
        requested_at: input.requested_at.to_owned(),
        signature_algorithm: signature_algorithm(&binding_public_key)?,
    };
    sign_request(provider, input.binding_key, &payload)
}

pub fn plan_renewal_import(
    verifier: &OfflineVerifier,
    license_bytes: &[u8],
    policy: &VerifiedPolicy,
    observed_capabilities: &SecurityCapabilities,
    current_state: &StatePayload,
) -> Result<CheckpointPlan, CoreError> {
    let verified = verifier.verify_license_for_runtime(
        license_bytes,
        policy,
        observed_capabilities,
        RevisionMode::RenewalImport {
            accepted_revision: current_state.license_revision,
        },
    )?;
    if verified.license_id != current_state.license_id {
        return Err(CoreError::new(
            CoreErrorCode::DeviceMismatch,
            "renewal changes license_id",
        ));
    }
    let mut next_state = current_state.clone();
    next_state.license_revision = verified.license_revision;
    next_state.license_epoch = verified.license_epoch;
    Ok(CheckpointPlan {
        next_state,
        license_bytes: Some(license_bytes.to_vec()),
        policy_bytes: None,
    })
}

pub fn plan_policy_import(
    policy_bytes: &[u8],
    verified_policy: &VerifiedPolicy,
    current_state: &StatePayload,
) -> Result<CheckpointPlan, CoreError> {
    if verified_policy.policy_sequence <= current_state.policy_sequence {
        return Err(CoreError::new(
            CoreErrorCode::PolicyRollbackDetected,
            "policy sequence must be strictly greater than installed high-water mark",
        ));
    }
    let mut next_state = current_state.clone();
    next_state.policy_sequence = verified_policy.policy_sequence;
    Ok(CheckpointPlan {
        next_state,
        license_bytes: None,
        policy_bytes: Some(policy_bytes.to_vec()),
    })
}

fn sign_request<T: serde::Serialize + Validate, P: DeviceKeyProvider + ?Sized>(
    provider: &P,
    binding_key: &KeyHandle,
    payload: &T,
) -> Result<Vec<u8>, CoreError> {
    payload.validate().map_err(protocol_error)?;
    let canonical = canonicalize(payload).map_err(protocol_error)?;
    let signature = provider
        .sign(binding_key, &canonical)
        .map_err(CoreError::from_provider)?;
    assemble_signed(payload, &signature).map_err(protocol_error)
}

fn tagged_key(bytes: Vec<u8>) -> TaggedPublicKey {
    TaggedPublicKey(encode_padded_base64(&bytes))
}

fn signature_algorithm(tagged_key: &[u8]) -> Result<SignatureAlgorithm, CoreError> {
    match tagged_key.first() {
        Some(0x01) => Ok(SignatureAlgorithm::Ed25519),
        Some(0x02) => Ok(SignatureAlgorithm::P256Sha256Raw),
        _ => Err(CoreError::new(
            CoreErrorCode::TamperDetected,
            "provider returned unsupported public-key tag",
        )),
    }
}

fn protocol_error(error: license_protocol::ProtocolError) -> CoreError {
    CoreError::new(CoreErrorCode::TamperDetected, error.detail)
}
