import { Client } from "@rootsdk/server-app";
import { NotificationServiceBase } from "@speedruncompetition/gen-server";
import {
  NotificationListRequest,
  NotificationListResponse,
  NotificationReadRequest,
  NotificationReadResponse,
} from "@speedruncompetition/gen-shared";
import { listNotifications, markNotificationsRead } from "./notificationRepository";

export class NotificationService extends NotificationServiceBase {
  async list(_request: NotificationListRequest, client: Client): Promise<NotificationListResponse> {
    return { notifications: await listNotifications(client.userId) };
  }

  async markRead(request: NotificationReadRequest, client: Client): Promise<NotificationReadResponse> {
    await markNotificationsRead(client.userId, request.ids, request.all);
    return {};
  }
}

export const notificationService = new NotificationService();
