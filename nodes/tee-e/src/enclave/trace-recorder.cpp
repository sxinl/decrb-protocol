#include "trace-recorder.h"

#include "../../../../shared/include/crypto.h"

namespace decrb::enclave {

Hash TraceRecorder::record_event(const ExecutionEvent& event) {
    events_.push_back(event);
    Hash hash = crypto::sha256_hashes({
        event.op_hash,
        event.dep_hash,
        event.input_root,
        event.output_root,
        event.previous_state,
        event.next_state,
    });
    event_hashes_.push_back(hash);
    return hash;
}

Hash TraceRecorder::tl1_root() const {
    return MerkleTree(event_hashes_).root();
}

Hash TraceRecorder::tl2_root() const {
    return MerkleTree({tl1_root()}).root();
}

std::vector<MerkleProofStep> TraceRecorder::proof(std::uint32_t event_index) const {
    return MerkleTree(event_hashes_).proof(event_index);
}

const std::vector<ExecutionEvent>& TraceRecorder::events() const {
    return events_;
}

}  // namespace decrb::enclave
