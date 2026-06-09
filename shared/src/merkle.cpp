#include "merkle.h"

#include "crypto.h"

#include <stdexcept>

namespace decrb {

static Hash hash_pair(const Hash& left, const Hash& right) {
    return crypto::sha256_hashes({left, right});
}

MerkleTree::MerkleTree(std::vector<Hash> leaves) {
    if (leaves.empty()) throw std::invalid_argument("MerkleTree requires leaves");
    levels_.push_back(std::move(leaves));
    while (levels_.back().size() > 1) {
        const auto& current = levels_.back();
        std::vector<Hash> next;
        next.reserve((current.size() + 1) / 2);
        for (std::size_t index = 0; index < current.size(); index += 2) {
            const Hash& left = current[index];
            const Hash& right = index + 1 < current.size() ? current[index + 1] : left;
            next.push_back(hash_pair(left, right));
        }
        levels_.push_back(std::move(next));
    }
}

const Hash& MerkleTree::root() const {
    return levels_.back().front();
}

const std::vector<std::vector<Hash>>& MerkleTree::levels() const {
    return levels_;
}

std::vector<MerkleProofStep> MerkleTree::proof(std::size_t leaf_index) const {
    if (leaf_index >= levels_.front().size()) throw std::out_of_range("Merkle leaf index");
    std::vector<MerkleProofStep> output;
    std::size_t index = leaf_index;
    for (std::size_t level = 0; level + 1 < levels_.size(); level++) {
        const auto& values = levels_[level];
        std::size_t sibling = index ^ 1;
        output.push_back({sibling < values.size() ? values[sibling] : values[index], sibling < index});
        index /= 2;
    }
    return output;
}

bool MerkleTree::verify(const Hash& leaf, const std::vector<MerkleProofStep>& proof, const Hash& root) {
    Hash accumulator = leaf;
    for (const auto& step : proof) {
        accumulator = step.sibling_on_left ? hash_pair(step.sibling, accumulator) : hash_pair(accumulator, step.sibling);
    }
    return accumulator == root;
}

}  // namespace decrb
