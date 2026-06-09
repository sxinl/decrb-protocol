#pragma once

#include "../../../../shared/include/merkle.h"
#include "../../../../shared/include/types.h"

namespace decrb::enclave {

class TraceRecorder {
public:
    Hash record_event(const ExecutionEvent& event);
    Hash tl1_root() const;
    Hash tl2_root() const;
    std::vector<MerkleProofStep> proof(std::uint32_t event_index) const;
    const std::vector<ExecutionEvent>& events() const;

private:
    std::vector<ExecutionEvent> events_;
    std::vector<Hash> event_hashes_;
};

}  // namespace decrb::enclave
