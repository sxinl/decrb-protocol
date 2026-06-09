#pragma once

#include "trace-recorder.h"

namespace decrb::enclave {

struct Opening {
    ExecutionEvent event;
    Hash event_hash{};
    std::vector<MerkleProofStep> merkle_proof;
    Hash resource_open{};
    Hash state_open{};
    Hash dependency_open{};
};

class ChallengeHandler {
public:
    explicit ChallengeHandler(const TraceRecorder& recorder);
    Opening generate_opening(std::uint32_t event_index) const;

private:
    const TraceRecorder& recorder_;
};

}  // namespace decrb::enclave
