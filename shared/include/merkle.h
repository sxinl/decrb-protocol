#pragma once

#include "types.h"

#include <vector>

namespace decrb {

struct MerkleProofStep {
    Hash sibling{};
    bool sibling_on_left{};
};

class MerkleTree {
public:
    explicit MerkleTree(std::vector<Hash> leaves);

    const Hash& root() const;
    const std::vector<std::vector<Hash>>& levels() const;
    std::vector<MerkleProofStep> proof(std::size_t leaf_index) const;

    static bool verify(const Hash& leaf, const std::vector<MerkleProofStep>& proof, const Hash& root);

private:
    std::vector<std::vector<Hash>> levels_;
};

}  // namespace decrb
