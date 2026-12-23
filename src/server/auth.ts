// 登入驗證：沿用大俠的 Firebase Google 登入（專案 wulinsurvivor）。前端拿 Firebase 的 ID token，伺服器驗簽章、發行者與對象。
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface AuthConfig {
  projectId: string; // Firebase 專案代號；空字串表示沒設定
  devAuth: boolean; // 本機開發用：接受 "dev:名字" 當作登入，正式環境一定要關
}
export interface Who {
  google?: boolean;
  uid: string;
  email: string;
  name: string;
}
export type AuthResult = ({ ok: true } & Who) | { ok: false; status: 401; reason: string };

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

/** keys 只有測試會傳；正式一律用 Google 公布的金鑰。 */
export function createAuth(cfg: AuthConfig, keys?: JWTVerifyGetKey) {
  const jwks = cfg.projectId ? (keys ?? createRemoteJWKSet(new URL(JWKS_URL))) : null;
  return async function auth(header: string | undefined): Promise<AuthResult> {
    const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return { ok: false, status: 401, reason: "請先登入" };
    if (token.startsWith("dev:")) {
      const name = token.slice(4);
      if (!cfg.devAuth || !/^[\w-]{1,24}$/.test(name)) return { ok: false, status: 401, reason: "登入無效" };
      return { ok: true, uid: "dev:" + name, email: name, name };
    }
    if (!jwks) return { ok: false, status: 401, reason: "伺服器還沒設定登入" };
    try {
      const { payload } = await jwtVerify(token, jwks, { issuer: `https://securetoken.google.com/${cfg.projectId}`, audience: cfg.projectId, algorithms: ["RS256"] });
      if (typeof payload.sub !== "string" || !payload.sub) return { ok: false, status: 401, reason: "登入無效" };
      const email = typeof payload.email === "string" && payload.email_verified === true ? payload.email.toLowerCase() : "";
      return { ok: true, google: (payload.firebase as any)?.sign_in_provider === "google.com", uid: payload.sub, email, name: typeof payload.name === "string" ? payload.name : "" };
    } catch {
      return { ok: false, status: 401, reason: "登入過期，請重新登入" };
    }
  };
}
