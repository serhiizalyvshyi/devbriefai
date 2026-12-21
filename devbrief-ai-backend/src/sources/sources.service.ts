import { ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../config/prisma.service';
import { DEFAULT_SOURCES, LONG_FORM_SOURCES, VISUAL_TOPICS } from './default-sources';
import { CreateSourceDto } from './dto/create-source.dto';
import { UpdateSourceDto } from './dto/update-source.dto';

@Injectable()
export class SourcesService implements OnModuleInit {
  private readonly logger = new Logger(SourcesService.name);

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureDefaultSources();
  }

  /** Insert missing catalog feeds. Never flips operator selection (UI checkboxes are client-side). */
  async ensureDefaultSources() {
    let created = 0;
    for (const source of DEFAULT_SOURCES) {
      const existing = await this.prisma.source.findUnique({ where: { name: source.name } });
      if (existing) continue;
      try {
        await this.prisma.source.create({
          data: {
            name: source.name,
            url: source.url,
            rssUrl: source.rssUrl,
            enabled: VISUAL_TOPICS.has(source.name),
            priority: source.priority,
          },
        });
        created++;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          continue;
        }
        this.logger.warn(`Failed to seed source ${source.name}: ${error instanceof Error ? error.message : error}`);
      }
    }
    if (created) this.logger.log(`Seeded ${created} default tech sources`);
  }

  async list() {
    const sources = await this.prisma.source.findMany({ orderBy: [{ priority: 'desc' }, { name: 'asc' }] });
    return sources.map(source => ({
      ...source, topic: VISUAL_TOPICS.get(source.name) ?? null,
      focus: LONG_FORM_SOURCES.find(feed => feed.name === source.name)?.focus ?? null,
    }))
      .sort((a, b) => Number(Boolean(b.topic)) - Number(Boolean(a.topic)));
  }

  async create(dto: CreateSourceDto) {
    try {
      return await this.prisma.source.create({
        data: {
          name: dto.name.trim(),
          url: dto.url.trim(),
          rssUrl: dto.rssUrl?.trim() || null,
          enabled: dto.enabled ?? true,
          priority: dto.priority ?? 50,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A source with this name already exists');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateSourceDto) {
    await this.ensureExists(id);
    try {
      return await this.prisma.source.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.url !== undefined ? { url: dto.url.trim() } : {}),
          ...(dto.rssUrl !== undefined ? { rssUrl: dto.rssUrl?.trim() || null } : {}),
          ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A source with this name already exists');
      }
      throw error;
    }
  }

  async remove(id: string) {
    await this.ensureExists(id);
    await this.prisma.source.delete({ where: { id } });
    return { ok: true };
  }

  async removeMany(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return { ok: true, deleted: 0 };
    const result = await this.prisma.source.deleteMany({ where: { id: { in: unique } } });
    return { ok: true, deleted: result.count };
  }

  private async ensureExists(id: string) {
    const source = await this.prisma.source.findUnique({ where: { id } });
    if (!source) throw new NotFoundException('Source not found');
    return source;
  }
}
