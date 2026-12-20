
import { Client } from "@rootsdk/server-app";
import {
  GameListRequest,
  GameListResponse,
  CategoryListRequest,
  CategoryListResponse,
  GameCreateRequest, GameCreateResponse, CategoryCreateRequest, CategoryCreateResponse,
} from "@speedruncompetition/gen-shared";
import { CatalogServiceBase } from "@speedruncompetition/gen-server";
import {
  listGames,
  listCategories,
  createGame, createCategory,
} from "./catalogRepository";
import { requireAdmin } from "./adminAccess";

export class CatalogService extends CatalogServiceBase {
  async listGames(
    request: GameListRequest,
    _client: Client,
  ): Promise<GameListResponse> {
    return {
      games: await listGames(request.search),
    };
  }

  async listCategories(
    request: CategoryListRequest,
    _client: Client,
  ): Promise<CategoryListResponse> {
    return {
      categories: await listCategories(
        request.gameId,
        request.search,
      ),
    };
  }

  async createGame(request: GameCreateRequest, client: Client): Promise<GameCreateResponse> {
    await requireAdmin(client);
    return { game: await createGame(request.name, request.description) };
  }

  async createCategory(request: CategoryCreateRequest, client: Client): Promise<CategoryCreateResponse> {
    await requireAdmin(client);
    return { category: await createCategory(request.gameId, request.name, request.description) };
  }
}

export const catalogService = new CatalogService();
