#include "local-prover.h"

#include "../../../../shared/include/bls.h"
#include "../../../../shared/include/crypto.h"

namespace decrb::enclave {

LocalProof LocalProver::generate_research_proof(const std::string& secret_key, const Opening& opening) {
    Hash statement = crypto::sha256_hashes({
        opening.event_hash,
        opening.event.input_root,
        opening.event.output_root,
        opening.event.previous_state,
        opening.event.next_state,
    });
    return {statement, BLSSignature::sign_research(secret_key, crypto::hash_to_bytes(statement))};
}

}  // namespace decrb::enclave
