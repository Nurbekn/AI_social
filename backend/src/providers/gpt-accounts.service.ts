import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  ServiceUnavailableException,
  HttpException,
  Inject,
} from '@nestjs/common';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isAllowedGptModel } from '../model-router/task-models';
import type { DatabaseService } from '../database/database.service';

type SessionStatus =
  'connected' | 'disconnected' | 'connecting' | 'reauth_required';

interface Session {
  status: SessionStatus;
  sharing: boolean;
  profileId?: string;
  profileLabel?: string;
  identity?: { name?: string; email?: string };
}

interface Profile {
  id: string;
  label: string;
  status: SessionStatus;
  sharing: boolean;
  identity?: { name?: string; email?: string };
}

interface ChatGPTClient {
  getSession(): Promise<Session>;
  signIn(options?: {
    newProfile?: boolean;
    profileId?: string;
    reconsent?: boolean;
    signal?: AbortSignal;
  }): Promise<Session>;
  listProfiles(): Promise<Profile[]>;
  selectProfile(id: string): Promise<Session>;
  disconnect(): Promise<void>;
  listModels(): Promise<{ slug: string; displayName: string }[]>;
  streamResponse(options: {
    model: string;
    instructions?: string;
    input: string | { role: 'user' | 'assistant'; content: string }[];
    signal?: AbortSignal;
  }): Promise<{ text: string }>;
}

@Injectable()
export class GptAccountsService {
  private client?: ChatGPTClient;
  private busy = false;
  private confirmedProfile?: string;
  private loadedConsent = false;

  constructor(@Inject('DatabaseService') private readonly db: DatabaseService) {}

  private async ensureConsentLoaded(): Promise<void> {
    if (this.loadedConsent) return;
    const row = await this.db.modelRoutingPolicy.findUnique({
      where: { id: 'owner' }, select: { gptConfirmedProfileId: true },
    });
    this.confirmedProfile = row?.gptConfirmedProfileId ?? undefined;
    this.loadedConsent = true;
  }

  private async persistConsent(profileId: string | null): Promise<void> {
    this.confirmedProfile = profileId ?? undefined;
    this.loadedConsent = true;
    await this.db.modelRoutingPolicy.upsert({
      where: { id: 'owner' },
      update: { gptConfirmedProfileId: profileId },
      create: { id: 'owner', gptConfirmedProfileId: profileId },
    });
  }

  private async getClient() {
    if (!this.client) {
      const path = resolve(
        process.env.AIOS_BACKEND_ROOT ?? process.cwd(),
        'scripts/chatgpt-client.mjs',
      );
      const module = (await import(pathToFileURL(path).href)) as {
        chatgpt: ChatGPTClient;
      };
      this.client = module.chatgpt;
    }
    return this.client;
  }

  private async exclusive<T>(
    operation: (client: ChatGPTClient) => Promise<T>,
  ): Promise<T> {
    if (this.busy) {
      throw new ConflictException('ChatGPT operation in progress');
    }
    this.busy = true;
    try {
      return await operation(await this.getClient());
    } finally {
      this.busy = false;
    }
  }

  private async manage<T>(
    operation: (client: ChatGPTClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.exclusive(operation);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException(
        'ChatGPT connection operation failed',
      );
    }
  }

  private safeSession(session: Session) {
    return {
      status: session.status,
      sharing: session.sharing,
      profileId: session.profileId ?? null,
      profileLabel: session.profileLabel ?? null,
      name: session.identity?.name ?? null,
      email: session.identity?.email ?? null,
      usageConfirmed:
        !!session.profileId && session.profileId === this.confirmedProfile,
    };
  }

  getStatus() {
    return this.manage(async (client) => {
      await this.ensureConsentLoaded();
      return this.safeSession(await client.getSession());
    });
  }

  listProfiles() {
    return this.manage(async (client) => {
      const profiles = await client.listProfiles();
      return profiles.map((profile) => ({
        id: profile.id,
        label: profile.label,
        status: profile.status,
        sharing: profile.sharing,
        email: profile.identity?.email ?? null,
      }));
    });
  }

  connect(newProfile = false) {
    return this.manage(async (client) => {
      await this.persistConsent(null);
      const session = await client.signIn({
        newProfile,
        signal: AbortSignal.timeout(300000),
      });
      return this.safeSession(session);
    });
  }

  selectProfile(id: string) {
    return this.manage(async (client) => {
      const profiles = await client.listProfiles();
      if (!profiles.some((profile) => profile.id === id)) {
        throw new NotFoundException('Profile not found');
      }
      await this.persistConsent(null);
      return this.safeSession(await client.selectProfile(id));
    });
  }

  disconnect() {
    return this.manage(async (client) => {
      await this.persistConsent(null);
      await client.disconnect();
      return this.safeSession(await client.getSession());
    });
  }

  listModels() {
    return this.manage(async (client) => {
      const session = await client.getSession();
      if (session.status !== 'connected' || !session.sharing) return [];
      return (await client.listModels())
        .filter(model =>
          isAllowedGptModel(
            model.slug,
            model.displayName,
          )
        )
        .map(model => ({
          slug: model.slug,
          displayName: model.displayName,
        }));
    });
  }

  confirmUsage() {
    return this.manage(async (client) => {
      const session = await client.getSession();
      if (
        session.status !== 'connected' ||
        !session.sharing ||
        !session.profileId
      ) {
        throw new ForbiddenException('ChatGPT plan usage unavailable');
      }
      await this.persistConsent(session.profileId);
      return this.safeSession(session);
    });
  }

  withInference<T>(
    operation: (client: ChatGPTClient) => Promise<T>,
  ): Promise<T> {
    return this.exclusive(async (client) => {
      await this.ensureConsentLoaded();
      const session = await client.getSession();
      if (
        session.status !== 'connected' ||
        !session.sharing ||
        !session.profileId ||
        session.profileId !== this.confirmedProfile
      ) {
        throw new ForbiddenException('Provider usage not confirmed');
      }
      return operation(client);
    });
  }
}
