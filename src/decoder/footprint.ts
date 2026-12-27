import { Address, xdr } from "@stellar/stellar-sdk";
import type { AuthEntrySummary, LedgerKeySummary, ResourceFootprint } from "../types.js";
import { formatScVal } from "./scval.js";

/**
 * Summarizes a single LedgerKey XDR entry into a readable object.
 */
export function summarizeLedgerKey(key: xdr.LedgerKey): LedgerKeySummary {
  const kind = key.switch().name;
  const rawXdr = key.toXDR("base64");
  if (kind === "contractData") {
    const data = key.contractData();
    const dur = data.durability().name === "persistent" ? "persistent" : "temporary";
    return {
      kind,
      durability: dur,
      contractId: Address.fromScAddress(data.contract()).toString(),
      keySummary: formatScVal(data.key()),
      rawXdr,
    };
  }
  if (kind === "contractCode") {
    const code = key.contractCode();
    return {
      kind,
      hashHex: Buffer.from(code.hash()).toString("hex"),
      rawXdr,
    };
  }
  return { kind, rawXdr };
}

/**
 * Extracts Soroban ledger footprint and resource limits from SorobanTransactionData.
 */
export function decodeFootprint(sorobanData: xdr.SorobanTransactionData): ResourceFootprint {
  const resources = sorobanData.resources();
  const fp = resources.footprint();
  return {
    readOnly: fp.readOnly().map(summarizeLedgerKey),
    readWrite: fp.readWrite().map(summarizeLedgerKey),
    instructions: resources.instructions(),
    readBytes: resources.readBytes(),
    writeBytes: resources.writeBytes(),
    resourceFee: sorobanData.resourceFee().toString(),
  };
}

function countSubInvocations(inv: xdr.SorobanAuthorizedInvocation): number {
  const subs = inv.subInvocations();
  let total = subs.length;
  for (const sub of subs) {
    total += countSubInvocations(sub);
  }
  return total;
}

/**
 * Summarizes Soroban authorization entries attached to an InvokeHostFunction operation.
 */
export function decodeAuthEntries(entries: xdr.SorobanAuthorizationEntry[]): AuthEntrySummary[] {
  return entries.map((entry) => {
    const cred = entry.credentials();
    const credType = cred.switch().name;
    let address: string | undefined;
    let nonce: string | undefined;
    let signatureExpirationLedger: number | undefined;
    if (credType === "sorobanCredentialsAddress") {
      const addrCred = cred.address();
      address = Address.fromScAddress(addrCred.address()).toString();
      nonce = addrCred.nonce().toString();
      signatureExpirationLedger = addrCred.signatureExpirationLedger();
    }

    const root = entry.rootInvocation();
    const fn = root.function();
    const fnType = fn.switch().name;
    let contractId: string | undefined;
    let functionName: string | undefined;
    if (fnType === "sorobanAuthorizedFunctionTypeContractFn") {
      const contractFn = fn.contractFn();
      contractId = Address.fromScAddress(contractFn.contractAddress()).toString();
      functionName = contractFn.functionName().toString();
    }

    return {
      credentialType: credType,
      address,
      nonce,
      signatureExpirationLedger,
      functionType: fnType,
      contractId,
      functionName,
      subInvocationCount: countSubInvocations(root),
    };
  });
}
