#include "vse-engine.h"

#include "../../../../shared/include/crypto.h"
#include "../../../../shared/include/merkle.h"

#include <stdexcept>

namespace decrb::enclave {

Hash VSEEngine::load_task_graph(const Bytes& graph_bytes) {
    // The SGX build should parse the canonical protobuf/JSON graph here.
    // This research implementation stores a single Hash node over the input.
    graph_.clear();
    graph_.push_back({"node0", "Hash", {"input"}, true});
    values_["input"] = graph_bytes;
    state_ = crypto::sha256(graph_bytes);
    return crypto::sha256(graph_bytes);
}

Bytes VSEEngine::execute_step(std::uint32_t step_index) {
    if (step_index >= graph_.size()) throw std::out_of_range("VSE step index");
    const auto& node = graph_[step_index];
    const Bytes input = values_.at(node.inputs.front());
    const Hash output_hash = crypto::sha256(input);
    Bytes output = crypto::hash_to_bytes(output_hash);
    Hash previous = state_;
    state_ = crypto::sha256_many({crypto::hash_to_bytes(previous), output});
    events_.push_back({
        step_index,
        crypto::sha256(Bytes(node.op.begin(), node.op.end())),
        crypto::sha256(Bytes(node.inputs.front().begin(), node.inputs.front().end())),
        crypto::sha256(input),
        output_hash,
        previous,
        state_,
        output_hash,
        static_cast<std::uint8_t>(node.critical ? 1 : 0),
    });
    values_[node.id] = output;
    return output;
}

Bytes VSEEngine::execute_full(Hash& out_commit, Hash& tl1_root, Hash& tl2_root) {
    Bytes output;
    for (std::uint32_t index = 0; index < graph_.size(); index++) output = execute_step(index);
    std::vector<Hash> event_hashes;
    for (const auto& event : events_) event_hashes.push_back(crypto::sha256_hashes({event.output_root, event.next_state}));
    MerkleTree tl1(event_hashes);
    MerkleTree tl2({tl1.root()});
    tl1_root = tl1.root();
    tl2_root = tl2.root();
    out_commit = crypto::sha256(output);
    return output;
}

const std::vector<ExecutionEvent>& VSEEngine::events() const {
    return events_;
}

}  // namespace decrb::enclave
