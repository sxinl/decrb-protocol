#include "crypto.h"
#include "merkle.h"

#include <cassert>

int main() {
    decrb::Hash a = decrb::crypto::sha256({1, 2, 3});
    decrb::Hash b = decrb::crypto::sha256({4, 5, 6});
    decrb::MerkleTree tree({a, b});
    auto proof = tree.proof(0);
    assert(decrb::MerkleTree::verify(a, proof, tree.root()));
    return 0;
}
