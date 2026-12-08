import type { DatabaseSync } from 'node:sqlite';
import type { DashboardSummary, GlobalSearchResults } from '../../../shared/types.ts';
import { AdminWorksRepository } from './adminWorksRepo.ts';
import { ArchiveRepository } from './archiveRepo.ts';
import { CasesRepository } from './casesRepo.ts';
import { ClientsRepository } from './clientsRepo.ts';
import { HearingsRepository } from './hearingsRepo.ts';
import { PoaRepository } from './poaRepo.ts';
import { TasksRepository } from './tasksRepo.ts';

export class DashboardRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  getSummary(referenceDate: Date = new Date()): DashboardSummary {
    const openCases = (
      this.db.prepare("SELECT COUNT(*) AS count FROM cases WHERE status = 'open'").get() as { count: number }
    ).count;
    const closedCases = (
      this.db.prepare("SELECT COUNT(*) AS count FROM cases WHERE status = 'closed'").get() as { count: number }
    ).count;
    const pendingCases = (
      this.db.prepare("SELECT COUNT(*) AS count FROM cases WHERE status = 'pending'").get() as { count: number }
    ).count;
    const totalClients = (
      this.db.prepare('SELECT COUNT(*) AS count FROM clients').get() as { count: number }
    ).count;
    const totalDocuments = (
      this.db.prepare('SELECT COUNT(*) AS count FROM documents').get() as { count: number }
    ).count;
    const activePoasCount = (
      this.db.prepare("SELECT COUNT(*) AS count FROM powers_of_attorney WHERE status = 'active'").get() as { count: number }
    ).count;
    const pendingAdminWorksCount = (
      this.db.prepare("SELECT COUNT(*) AS count FROM admin_works WHERE status != 'completed'").get() as { count: number }
    ).count;

    const hearingsRepo = new HearingsRepository(this.db);
    const tasksRepo = new TasksRepository(this.db);
    const archiveRepo = new ArchiveRepository(this.db);
    const casesRepo = new CasesRepository(this.db);

    const upcomingHearings = hearingsRepo.list({ timeFilter: 'upcoming', referenceDate });
    const overdueTasks = tasksRepo.list({ status: 'overdue', referenceDate });
    const recentDocuments = archiveRepo.listDocuments().slice(0, 6);
    const activeCases = casesRepo.list({ status: 'open' }).slice(0, 5);

    return {
      stats: {
        openCases,
        closedCases,
        pendingCases,
        totalClients,
        upcomingHearingsCount: upcomingHearings.length,
        overdueTasksCount: overdueTasks.length,
        totalDocuments,
        activePoasCount,
        pendingAdminWorksCount
      },
      upcomingHearings: upcomingHearings.slice(0, 6),
      overdueTasks,
      recentDocuments,
      activeCases
    };
  }

  globalSearch(query: string): GlobalSearchResults {
    const trimmed = query.trim();
    if (!trimmed) {
      return { query: '', clients: [], cases: [], documents: [], poas: [], adminWorks: [] };
    }

    const clientsRepo = new ClientsRepository(this.db);
    const casesRepo = new CasesRepository(this.db);
    const archiveRepo = new ArchiveRepository(this.db);
    const poaRepo = new PoaRepository(this.db);
    const adminWorksRepo = new AdminWorksRepository(this.db);

    return {
      query: trimmed,
      clients: clientsRepo.list(trimmed).slice(0, 8),
      cases: casesRepo.list({ search: trimmed }).slice(0, 8),
      documents: archiveRepo.listDocuments({ search: trimmed }).slice(0, 8),
      poas: poaRepo.list({ search: trimmed }).slice(0, 6),
      adminWorks: adminWorksRepo.list({ search: trimmed }).slice(0, 6)
    };
  }
}
