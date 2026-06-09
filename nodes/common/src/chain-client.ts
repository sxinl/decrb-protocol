import {
  auditAbi,
  loadContractAddresses,
  paymentAbi,
  registryAbi,
  taskAbi,
  type ContractAddresses,
} from "@decrb/shared";
import {
  Contract,
  JsonRpcProvider,
  NonceManager,
  Wallet,
  type ContractTransactionReceipt,
} from "ethers";
import { readFile } from "node:fs/promises";

import { Logger } from "./logger.ts";

export enum ChainErrorType {
  Network = "NETWORK_ERROR",
  InsufficientGas = "INSUFFICIENT_GAS",
  NonceTooLow = "NONCE_TOO_LOW",
  Reverted = "CALL_EXCEPTION",
  Timeout = "TIMEOUT",
  Unknown = "UNKNOWN",
}

export interface ChainClientOptions {
  rpcUrl: string;
  privateKey: string;
  contractAddresses: ContractAddresses;
  confirmBlocks?: number;
  logger?: Logger;
}

export abstract class ChainClient {
  readonly provider: JsonRpcProvider;
  readonly wallet: NonceManager;
  readonly registry: Contract;
  readonly task: Contract;
  readonly audit: Contract;
  readonly payment: Contract;
  readonly addresses: ContractAddresses;
  protected readonly confirmBlocks: number;
  protected readonly log: Logger;

  constructor(options: ChainClientOptions) {
    this.addresses = options.contractAddresses;
    this.provider = new JsonRpcProvider(options.rpcUrl, options.contractAddresses.chainId);
    this.wallet = new NonceManager(new Wallet(options.privateKey, this.provider));
    this.registry = new Contract(options.contractAddresses.registry, registryAbi, this.wallet);
    this.task = new Contract(options.contractAddresses.task, taskAbi, this.wallet);
    this.audit = new Contract(options.contractAddresses.audit, auditAbi, this.wallet);
    this.payment = new Contract(options.contractAddresses.payment, paymentAbi, this.wallet);
    this.confirmBlocks = options.confirmBlocks ?? 1;
    this.log = options.logger ?? new Logger("chain-client");
  }

  static async fromEnvironment<T extends ChainClient>(
    factory: (options: ChainClientOptions) => T,
    logger = new Logger("chain-client"),
  ): Promise<T> {
    const contractPath = process.env.CONTRACT_ADDRESSES_PATH ?? "./config/contract-addresses.json";
    const addresses = await loadContractAddresses(contractPath);
    const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8545";
    if (process.env.SECURE_EXPERIMENT === "1" && process.env.PRIVATE_KEY) {
      throw new Error("Secure mode forbids PRIVATE_KEY; use an enclave encrypted PRIVATE_KEY_FILE");
    }
    const privateKey = process.env.PRIVATE_KEY_FILE
      ? (await readFile(process.env.PRIVATE_KEY_FILE, "utf8")).trim()
      : process.env.PRIVATE_KEY;
    if (!privateKey) throw new Error("PRIVATE_KEY is required");
    return factory({ rpcUrl, privateKey, contractAddresses: addresses, logger });
  }

  async assertNetwork(): Promise<void> {
    const network = await this.provider.getNetwork();
    if (Number(network.chainId) !== this.addresses.chainId) {
      throw new Error(`Connected chainId ${network.chainId} != configured ${this.addresses.chainId}`);
    }
    const address = await this.wallet.getAddress();
    const balance = await this.provider.getBalance(address);
    if (balance === 0n) throw new Error(`Wallet ${address} has zero ETH`);
  }

  async sendPrepared(
    transactionPromise: Promise<{ wait(confirmations?: number): Promise<ContractTransactionReceipt | null> }>,
  ): Promise<ContractTransactionReceipt> {
    try {
      const tx = await transactionPromise;
      const receipt = await tx.wait(this.confirmBlocks);
      if (receipt === null) throw new Error("Transaction was dropped before confirmation");
      return receipt;
    } catch (error) {
      const kind = this.classifyError(error);
      this.log.error("chain transaction failed", { kind, error: String(error) });
      throw error;
    }
  }

  listen(contract: Contract, eventName: string, callback: (...args: unknown[]) => Promise<void>): void {
    contract.on(eventName, async (...args: unknown[]) => {
      try {
        await callback(...args);
      } catch (error) {
        this.log.error("event callback failed", { eventName, error: String(error) });
      }
    });
  }

  classifyError(error: unknown): ChainErrorType {
    const message = String((error as { message?: unknown }).message ?? error).toLowerCase();
    const code = String((error as { code?: unknown }).code ?? "");
    if (code.includes("CALL_EXCEPTION") || message.includes("revert")) return ChainErrorType.Reverted;
    if (message.includes("nonce too low") || message.includes("already known")) return ChainErrorType.NonceTooLow;
    if (message.includes("intrinsic gas") || message.includes("out of gas")) return ChainErrorType.InsufficientGas;
    if (message.includes("timeout")) return ChainErrorType.Timeout;
    if (message.includes("network") || message.includes("connection")) return ChainErrorType.Network;
    return ChainErrorType.Unknown;
  }
}
