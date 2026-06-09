#include "bls_mcl.h"

#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

void usage() {
    std::cerr << "usage:\n"
              << "  decrb-bls keygen\n"
              << "  decrb-bls sign <secret-key-hex> <digest-hex>\n"
              << "  decrb-bls aggregate <signature-hex>...\n"
              << "  decrb-bls verify <public-key-hex> <digest-hex> <signature-hex>\n";
}

}  // namespace

int main(int argc, char** argv) {
    try {
        if (argc < 2) {
            usage();
            return 2;
        }
        const std::string command = argv[1];
        if (command == "keygen" && argc == 2) {
            const auto key = decrb::MclBLS12381::keygen();
            std::cout << "{\"secretKey\":\"" << key.secret_key
                      << "\",\"publicKey\":\"" << key.public_key
                      << "\",\"proofOfPossession\":\"" << key.proof_of_possession
                      << "\",\"negativePopMessagePoint\":\"" << key.negative_pop_message_point
                      << "\"}\n";
            return 0;
        }
        if (command == "sign" && argc == 4) {
            const auto signature = decrb::MclBLS12381::sign_digest(argv[2], argv[3]);
            std::cout << "{\"signature\":\"" << signature.signature
                      << "\",\"negativeMessagePoint\":\"" << signature.negative_message_point
                      << "\"}\n";
            return 0;
        }
        if (command == "aggregate" && argc >= 3) {
            std::vector<std::string> signatures;
            for (int index = 2; index < argc; index++) signatures.emplace_back(argv[index]);
            std::cout << "{\"signature\":\""
                      << decrb::MclBLS12381::aggregate_signatures(signatures)
                      << "\"}\n";
            return 0;
        }
        if (command == "verify" && argc == 5) {
            const bool valid = decrb::MclBLS12381::verify_digest(argv[2], argv[3], argv[4]);
            std::cout << "{\"valid\":" << (valid ? "true" : "false") << "}\n";
            return valid ? 0 : 1;
        }
        usage();
        return 2;
    } catch (const std::exception& error) {
        std::cerr << "decrb-bls: " << error.what() << '\n';
        return 1;
    }
}
