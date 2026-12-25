import { adminApi } from "./adminApi";
import { authApi } from "./authApi";
import { catalogApi } from "./catalogApi";
import { examApi } from "./examApi";
import { learningApi } from "./learningApi";
import { gameApi } from "./gameApi";
import { userStateApi } from "./userStateApi";

export const api = {
  ...authApi,
  ...catalogApi,
  ...learningApi,
  ...gameApi,
  ...userStateApi,
};

export { adminApi, authApi, catalogApi, examApi, learningApi, gameApi, userStateApi };
export type { AuthUser, AuthSessionResponse, AuthMeResponse } from "./authApi";
export { speakJa, stopSpeaking } from "./speech";
