import { Client, rootServer, UserGuid } from "@rootsdk/server-app";
import {
  FeedbackCreateRequest, FeedbackCreateResponse, FeedbackEntry,
} from "@speedruncompetition/gen-shared";
import { FeedbackServiceBase } from "@speedruncompetition/gen-server";
import { listModeratorIds } from "./adminAccess";
import { notifyUsers } from "./notificationRepository";

async function authorName(id: string): Promise<string> {
  try {
    const member = await rootServer.community.communityMembers.get({ userId: id as UserGuid });
    return member.username || member.nickname || "";
  } catch {
    return "";
  }
}

export class FeedbackService extends FeedbackServiceBase {
  async create(request: FeedbackCreateRequest, client: Client): Promise<FeedbackCreateResponse> {
    const game = request.game.trim();
    const category = request.category.trim();
    const text = request.text.trim();
    if (request.kind !== "category") throw new Error("Invalid suggestion type.");
    if (!text || text.length > 2000) throw new Error("Invalid feedback text.");
    if (!game || !category || game.length > 100 || category.length > 100) {
      throw new Error("Invalid category proposal.");
    }
    const entry: FeedbackEntry = {
      id: crypto.randomUUID(), kind: "category", game, category,
      text, rating: 0,
      authorName: await authorName(client.userId), createdAt: new Date().toISOString(),
    };
    const recipients = listModeratorIds();
    if (!recipients.length) throw new Error("No community administrators available.");
    await notifyUsers(recipients, {
      kind: "category_suggestion",
      title: "Nouvelle suggestion de catégorie",
      body: `${entry.authorName || "Membre"} · ${game} · ${category}\n${text}`,
      tournamentId: "",
    });
    return { entry };
  }
}

export const feedbackService = new FeedbackService();
