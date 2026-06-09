# DEC-RB / PoSE Protocol v2

本仓库实现 `rve_protocol_v2.docx` 对应的三档实验流程：

- `basic`: DEC-RB + RDT + TEE/VSE + PoTC
- `lite`: Basic + PoSE-Lite L1 抽样审计
- `enhanced`: Lite + L2 组证明 + 关键事件 local proof

## 快速验证

要求 Node.js 20.14+，推荐 Node.js 22。

```powershell
npm install
npm test
npm run contracts:compile
npm run contracts:test
npm run typecheck:secure
```

一键运行完整交互：

```powershell
npm run lab -- basic
npm run lab -- lite
npm run lab -- enhanced
```

## 安全边界

一键实验使用 `ResearchCryptoVerifier`，用于流程调试，不构成 SGX/BLS 安全实验。

真实实验要求：

- Intel SGX ECDSA Quote + DCAP QVL
- TEE-E 和每个 RVE 运行于完整的 Gramine 测量边界
- 相互 RA-TLS 和证明后密钥配置
- mcl BLS12-381 + Besu EIP-2537
- 四验证节点 Besu QBFT
- 至少 3 个 RVE、3 个 Auditor、2-of-3 DCAP verifier
- Enhanced 配置真实 `ILocalProofVerifier`

没有 local-proof verifier 时，安全 Enhanced 模式会 fail closed。

## 文档

- [中文部署手册](docs/deployment-guide-zh.md)
- [安全声明矩阵](SECURITY.md)
- [协议说明](docs/protocol-spec.md)
- [安全升级报告](docs/secure-upgrade-report.md)
- [SGX 测量边界](deploy/sgx/README.md)
