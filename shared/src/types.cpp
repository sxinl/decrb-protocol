#include "types.h"

namespace decrb {
static_assert(sizeof(Hash) == 32, "DEC-RB hashes are fixed 32-byte SHA-256 digests");
}
