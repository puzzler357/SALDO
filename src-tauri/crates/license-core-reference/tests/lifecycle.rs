use license_core::{
    activation_challenge, create_activation_request, create_renewal_request,
    ActivationRequestInput, AttestationCapabilityObservation, BoundUniformDeviceKeyCapabilityProbe,
    CapabilityComposer, CoreErrorCode, LocalAttestationCapabilityProbe, RenewalRequestInput,
    RollbackCapabilityObservation, VirtualizationCapabilityObservation,
};
use license_core_platform::{
    AttestationPolicy, CapabilityProbe, DeviceKeyProvider, KeyPurpose, PlatformAttestation,
    ProviderError, RollbackCounterProvider,
};
use license_core_reference::ReferenceProvider;
use license_protocol::{
    derive_device_id, parse_signed, verify_ed25519, ActivationRequestPayload, AttestationLevel,
    RenewalRequestPayload, MAX_REQUEST_BYTES,
};
use sha2::{Digest, Sha256};

const INSTALLATION_ID: &str = "5f3ebefa-858d-4d88-a61b-e65df680d99b";
const ACTIVATION_ID: &str = "550e8400-e29b-41d4-a716-446655440000";
const REQUEST_ID: &str = "67e55044-10b1-426f-9247-bb680e5fe0c8";
const PRODUCT_ID: &str = "com.gas.accounting";
const NOW: &str = "2026-07-28T00:00:00Z";

struct FixedProbe<T>(T);

impl<T> CapabilityProbe<T> for FixedProbe<T>
where
    T: Clone + Send + Sync,
{
    fn probe(&self) -> Result<T, ProviderError> {
        Ok(self.0.clone())
    }
}

#[test]
fn activation_request_is_offline_signed_and_idempotent_for_fixed_input() {
    let provider = ReferenceProvider::new();
    let identity = provider
        .generate_key(INSTALLATION_ID, KeyPurpose::Identity)
        .expect("identity");
    let binding = provider
        .generate_key(ACTIVATION_ID, KeyPurpose::LicenseBinding)
        .expect("binding");
    let state = provider
        .generate_key(ACTIVATION_ID, KeyPurpose::StateSigning)
        .expect("state");
    let challenge = activation_challenge(REQUEST_ID, PRODUCT_ID);
    let attestation = provider.attest(&challenge).expect("attestation");
    let provider_report = provider.probe_capabilities().expect("capabilities");
    let counter = provider
        .create_counter(ACTIVATION_ID)
        .expect("activation counter");
    let key_probe = BoundUniformDeviceKeyCapabilityProbe::new(
        &provider,
        INSTALLATION_ID,
        ACTIVATION_ID,
        &identity,
        &binding,
        &state,
    );
    let rollback_probe =
        FixedProbe(
            RollbackCapabilityObservation::new(provider_report.rollback_protection)
                .bind_to_counter(ACTIVATION_ID, &counter.handle, counter.counter_id.clone()),
        );
    let attestation_policy = AttestationPolicy {
        product_id: PRODUCT_ID.to_string(),
        challenge_sha256: Sha256::digest(challenge).into(),
    };
    let attestation_probe = LocalAttestationCapabilityProbe::new(
        &provider,
        &challenge,
        &attestation,
        &attestation_policy,
    );
    let virtualization_probe = FixedProbe(VirtualizationCapabilityObservation::new(
        provider_report.virtualization,
    ));
    let capabilities = CapabilityComposer::new(
        &key_probe,
        &rollback_probe,
        &attestation_probe,
        &virtualization_probe,
    )
    .probe()
    .expect("composed capabilities");

    let build = || {
        create_activation_request(
            &provider,
            ActivationRequestInput {
                request_id: REQUEST_ID,
                installation_id: INSTALLATION_ID,
                activation_id: ACTIVATION_ID,
                product_id: PRODUCT_ID,
                created_at: NOW,
                identity_key: &identity,
                binding_key: &binding,
                state_signing_key: &state,
                counter: &counter.handle,
                counter_id: &counter.counter_id,
                capabilities: &capabilities,
                attestation: Some(attestation.clone()),
            },
        )
        .expect("request")
    };
    let first = build();
    assert_eq!(first, build());

    let other_activation = "b6a7c8d9-e0f1-4a2b-8c3d-4e5f60718293";
    for (request_id, product_id, reason) in [
        (
            "a7b8c9d0-e1f2-4a3b-8c4d-5e6f708192a3",
            PRODUCT_ID,
            "request ID",
        ),
        (REQUEST_ID, "com.gas.other", "product ID"),
    ] {
        assert_eq!(
            create_activation_request(
                &provider,
                ActivationRequestInput {
                    request_id,
                    installation_id: INSTALLATION_ID,
                    activation_id: ACTIVATION_ID,
                    product_id,
                    created_at: NOW,
                    identity_key: &identity,
                    binding_key: &binding,
                    state_signing_key: &state,
                    counter: &counter.handle,
                    counter_id: &counter.counter_id,
                    capabilities: &capabilities,
                    attestation: Some(attestation.clone()),
                },
            )
            .expect_err(&format!(
                "attestation binding must reject a different {reason}"
            ))
            .code,
            CoreErrorCode::TamperDetected
        );
    }
    assert_eq!(
        create_activation_request(
            &provider,
            ActivationRequestInput {
                request_id: REQUEST_ID,
                installation_id: INSTALLATION_ID,
                activation_id: ACTIVATION_ID,
                product_id: PRODUCT_ID,
                created_at: NOW,
                identity_key: &identity,
                binding_key: &binding,
                state_signing_key: &state,
                counter: &counter.handle,
                counter_id: &counter.counter_id,
                capabilities: &capabilities,
                attestation: None,
            },
        )
        .expect_err("bound evidence cannot be silently omitted")
        .code,
        CoreErrorCode::TamperDetected
    );

    let unbound_attestation_probe = FixedProbe(
        AttestationCapabilityObservation::new(AttestationLevel::LocalUnverified, None)
            .expect("syntactically valid observation"),
    );
    assert_eq!(
        CapabilityComposer::new(
            &key_probe,
            &rollback_probe,
            &unbound_attestation_probe,
            &virtualization_probe,
        )
        .probe()
        .expect_err("non-none attestation capability requires exact bound evidence")
        .code,
        CoreErrorCode::TamperDetected
    );

    let wrong_counter_probe = FixedProbe(
        RollbackCapabilityObservation::new(provider_report.rollback_protection).bind_to_counter(
            other_activation,
            &counter.handle,
            counter.counter_id.clone(),
        ),
    );
    let wrong_counter_capabilities = CapabilityComposer::new(
        &key_probe,
        &wrong_counter_probe,
        &attestation_probe,
        &virtualization_probe,
    )
    .probe()
    .expect("composition preserves the observed counter activation");
    assert_eq!(
        create_activation_request(
            &provider,
            ActivationRequestInput {
                request_id: REQUEST_ID,
                installation_id: INSTALLATION_ID,
                activation_id: ACTIVATION_ID,
                product_id: PRODUCT_ID,
                created_at: NOW,
                identity_key: &identity,
                binding_key: &binding,
                state_signing_key: &state,
                counter: &counter.handle,
                counter_id: &counter.counter_id,
                capabilities: &wrong_counter_capabilities,
                attestation: Some(attestation.clone()),
            },
        )
        .expect_err("counter observation from another activation cannot authorize this request")
        .code,
        CoreErrorCode::TamperDetected
    );

    let other_binding = provider
        .generate_key(other_activation, KeyPurpose::LicenseBinding)
        .expect("other binding");
    let other_state = provider
        .generate_key(other_activation, KeyPurpose::StateSigning)
        .expect("other state");
    assert_eq!(
        create_activation_request(
            &provider,
            ActivationRequestInput {
                request_id: REQUEST_ID,
                installation_id: INSTALLATION_ID,
                activation_id: other_activation,
                product_id: PRODUCT_ID,
                created_at: NOW,
                identity_key: &identity,
                binding_key: &other_binding,
                state_signing_key: &other_state,
                counter: &counter.handle,
                counter_id: &counter.counter_id,
                capabilities: &capabilities,
                attestation: Some(attestation.clone()),
            },
        )
        .expect_err("capabilities from activation A cannot authorize activation B")
        .code,
        CoreErrorCode::TamperDetected
    );
    let mut other_attestation = attestation.clone();
    other_attestation.evidence.push(0);
    assert_eq!(
        create_activation_request(
            &provider,
            ActivationRequestInput {
                request_id: REQUEST_ID,
                installation_id: INSTALLATION_ID,
                activation_id: ACTIVATION_ID,
                product_id: PRODUCT_ID,
                created_at: NOW,
                identity_key: &identity,
                binding_key: &binding,
                state_signing_key: &state,
                counter: &counter.handle,
                counter_id: &counter.counter_id,
                capabilities: &capabilities,
                attestation: Some(other_attestation),
            },
        )
        .expect_err("capabilities from evidence A cannot authorize evidence B")
        .code,
        CoreErrorCode::TamperDetected
    );

    let parsed =
        parse_signed::<ActivationRequestPayload>(&first, MAX_REQUEST_BYTES).expect("strict parse");
    let tagged_identity = provider.public_key(&identity).expect("identity public");
    assert_eq!(
        parsed.payload.device_id,
        derive_device_id(&tagged_identity).expect("device id")
    );
    verify_binding_signature(
        &provider,
        &binding,
        &parsed.canonical_payload,
        &parsed.signature,
    );
}

#[test]
fn renewal_request_proves_current_binding_key_ownership() {
    let provider = ReferenceProvider::new();
    let binding = provider
        .generate_key(ACTIVATION_ID, KeyPurpose::LicenseBinding)
        .expect("binding");
    let tagged_binding = provider.public_key(&binding).expect("binding public");
    let request = create_renewal_request(
        &provider,
        RenewalRequestInput {
            request_id: REQUEST_ID,
            product_id: PRODUCT_ID,
            license_id: "9f1c0d32-1fb2-4a17-b663-237d871a1ba4",
            current_license_revision: 7,
            device_id: &derive_device_id(
                &provider
                    .generate_key(INSTALLATION_ID, KeyPurpose::Identity)
                    .and_then(|handle| provider.public_key(&handle))
                    .expect("identity"),
            )
            .expect("device id"),
            requested_at: NOW,
            binding_key: &binding,
        },
    )
    .expect("renewal request");
    let parsed =
        parse_signed::<RenewalRequestPayload>(&request, MAX_REQUEST_BYTES).expect("strict parse");
    assert_eq!(parsed.payload.current_license_revision, 7);
    verify_ed25519(
        &tagged_binding[1..],
        &parsed.canonical_payload,
        &parsed.signature,
    )
    .expect("binding proof");
}

fn verify_binding_signature(
    provider: &ReferenceProvider,
    binding: &license_core_platform::KeyHandle,
    message: &[u8],
    signature: &[u8],
) {
    let tagged = provider.public_key(binding).expect("binding public");
    let raw: [u8; 32] = tagged[1..].try_into().expect("raw Ed25519");
    verify_ed25519(&raw, message, signature).expect("binding signature");
}
