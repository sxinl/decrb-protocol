#pragma once

#include "../../../../shared/include/types.h"

#include <map>
#include <string>
#include <vector>

namespace decrb::enclave {

struct GraphNode {
    std::string id;
    std::string op;
    std::vector<std::string> inputs;
    bool critical{};
};

class VSEEngine {
public:
    Hash load_task_graph(const Bytes& graph_bytes);
    Bytes execute_step(std::uint32_t step_index);
    Bytes execute_full(Hash& out_commit, Hash& tl1_root, Hash& tl2_root);
    const std::vector<ExecutionEvent>& events() const;

private:
    std::vector<GraphNode> graph_;
    std::map<std::string, Bytes> values_;
    std::vector<ExecutionEvent> events_;
    Hash state_{};
};

}  // namespace decrb::enclave
