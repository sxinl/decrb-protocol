#include "challenge-handler.h"

#include "../../../../shared/include/crypto.h"

namespace decrb::enclave {

ChallengeHandler::ChallengeHandler(const TraceRecorder& recorder) : recorder_(recorder) {}

Opening ChallengeHandler::generate_opening(std::uint32_t event_index) const {
    const auto& event = recorder_.events().at(event_index);
    Hash event_hash = crypto::sha256_hashes({
        event.op_hash,
        event.dep_hash,
        event.input_root,
        event.output_root,
        event.previous_state,
        event.next_state,
    });
    return {
        event,
        event_hash,
        recorder_.proof(event_index),
        event.resource_token,
        crypto::sha256_hashes({event.previous_state, event.next_state}),
        event.dep_hash,
    };
}

}  // namespace decrb::enclave
