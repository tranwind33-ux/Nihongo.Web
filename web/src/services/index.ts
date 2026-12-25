import { catalogApi } from "./catalogApi";
import { learningApi } from "./learningApi";
import { gameApi } from "./gameApi";
import { userStateApi } from "./userStateApi";

export const api = {
  ...catalogApi,
  ...learningApi,
  ...gameApi,
  ...userStateApi,
};

export { catalogApi, learningApi, gameApi, userStateApi };
export { speakJa, stopSpeaking } from "./speech";
