// Paid application licensing. The Play ID is scoped to this package, not an email or Firebase UID.
import { createHash, createPublicKey, randomBytes, randomInt, verify } from "node:crypto";

export const digest = (s:string) => createHash("sha256").update(s).digest("hex");
export const ticket = () => randomBytes(32).toString("hex");
export const nonce = () => randomInt(1, 2147483647);
export const tokenOK = (v:unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

export function playKey() {
  const der = process.env.RPG_PLAY_PUBLIC_KEY?.replace(/\s/g,"");
  if (!der) return null;
  const key = createPublicKey({key:Buffer.from(der,"base64"), type:"spki", format:"der"});
  return key.asymmetricKeyType === "rsa" ? key : null;
}

export function checkPlay(data:unknown, signature:unknown, now:number) {
  const key = playKey();
  if (!key || typeof data !== "string" || typeof signature !== "string") return null;
  // Google LVL's signed response format and algorithm.
  if (!verify("RSA-SHA1", Buffer.from(data), key, Buffer.from(signature,"base64"))) return null;
  const fields = data.split(":",1)[0].split("|");
  const [code, challenge, pkg, version, user, time] = fields;
  if (fields.length !== 6 || !["0","1"].includes(code) || pkg !== "com.siwen.wulinrpg" ||
      !/^[1-9]\d{0,9}$/.test(challenge) || !/^[1-9]\d*$/.test(version) || !user ||
      !/^\d{13}$/.test(time) || Math.abs(now-Number(time)) > 300000) return null;
  return {owned:code==="0", owner:digest(pkg+"|"+user), challenge:Number(challenge), issued:Number(time)};
}
