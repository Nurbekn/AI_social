import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class MemoryService {
  constructor(private readonly db: DatabaseService) {}
  async save(brandId: string, category: string, content: string) {
    if (!(await this.db.brandProfile.findUnique({ where: { id: brandId } })))
      throw new NotFoundException('Brand not found');
    return this.db.memoryNote.create({
      data: { brandId, category, content: content.trim() },
    });
  }
  list(brandId: string) {
    return this.db.memoryNote.findMany({
      where: { brandId, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
  async archive(id: string) {
    const result = await this.db.memoryNote.updateMany({
      where: { id, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (result.count !== 1) throw new NotFoundException('Memory not found');
    return { status: 'ARCHIVED' };
  }
}
