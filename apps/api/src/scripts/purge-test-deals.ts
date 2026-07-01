/**
 * Purge all deals (and their chat/mock-tx/dispute/archive-topic history) from the DB.
 *
 * Context (ADR-0018, EscrowVault v3.1): the previous per-deal `DealEscrow` contracts
 * are not migrated to the new `EscrowVault`. All deals created against the old
 * contract are test data — there is no on-chain fund recovery for them, they are
 * simply abandoned on testnet. This script wipes the corresponding off-chain state
 * (deals, messages, mock transactions, disputes, dispute evidence) and best-effort
 * deletes any archive forum topics, so the DB starts clean for EscrowVault v3.1.
 *
 * Users, PlatformConfig and AiPlatformConfig are NOT touched.
 *
 * Usage (from apps/api):
 *   npx tsx src/scripts/purge-test-deals.ts            # dry run — reports what would be deleted
 *   npx tsx src/scripts/purge-test-deals.ts --confirm  # actually deletes everything
 *
 * Or via the npm script:
 *   npm run purge:test-deals                 # dry run
 *   npm run purge:test-deals -- --confirm    # actually deletes everything
 *
 * Requires DATABASE_URL. TELEGRAM_BOT_TOKEN is optional — without it archive
 * topics are left in Telegram (only the DB pointer is removed); use
 * --skip-archive to skip the Telegram calls entirely.
 */
import { isBotConfigured } from '../config.js';
import { prisma } from '../db.js';
import { deleteForumTopic } from '../lib/telegramBot.js';

const args = process.argv.slice(2);
const confirmed = args.includes('--confirm');
const skipArchive = args.includes('--skip-archive');

async function main() {
  const [dealCount, messageCount, mockTxCount, disputeCount, evidenceCount] = await Promise.all([
    prisma.deal.count(),
    prisma.message.count(),
    prisma.mockTransaction.count(),
    prisma.dispute.count(),
    prisma.disputeEvidence.count(),
  ]);

  console.log('Don Trust — purge test deals (ADR-0018 EscrowVault v3.1)\n');
  console.log('Found:');
  console.log(`  deals:             ${dealCount}`);
  console.log(`  messages:          ${messageCount}`);
  console.log(`  mock transactions: ${mockTxCount}`);
  console.log(`  disputes:          ${disputeCount}`);
  console.log(`  dispute evidence:  ${evidenceCount}`);

  if (dealCount === 0) {
    console.log('\nNothing to purge.');
    return;
  }

  const dealsWithTopics = await prisma.deal.findMany({
    where: { archiveForumChatId: { not: null }, archiveThreadId: { not: null } },
    select: { id: true, title: true, archiveForumChatId: true, archiveThreadId: true },
  });
  console.log(`  archive topics:    ${dealsWithTopics.length}`);

  const dealsWithEscrow = await prisma.deal.count({
    where: { escrowContractAddress: { not: null } },
  });
  if (dealsWithEscrow > 0) {
    console.log(
      `\nWARNING: ${dealsWithEscrow} deal(s) have an on-chain escrowContractAddress. ` +
        `Per ADR-0018, old per-deal DealEscrow contracts are NOT migrated or recovered — ` +
        `any locked testnet funds stay abandoned on the old contract.`,
    );
  }

  if (!confirmed) {
    console.log(
      '\nDry run — no data was deleted. Re-run with --confirm to purge, ' +
        'or add --skip-archive to skip Telegram archive-topic deletion.',
    );
    return;
  }

  if (!skipArchive && dealsWithTopics.length > 0) {
    if (!isBotConfigured()) {
      console.warn('\nTELEGRAM_BOT_TOKEN not set — skipping archive topic deletion (DB refs will still be purged).');
    } else {
      console.log(`\nDeleting ${dealsWithTopics.length} archive topic(s)...`);
      for (const deal of dealsWithTopics) {
        try {
          await deleteForumTopic(deal.archiveForumChatId!, deal.archiveThreadId!);
        } catch (err) {
          console.error(`  failed to delete topic for deal ${deal.id} (${deal.title}):`, err);
        }
      }
    }
  }

  console.log('\nDeleting deals (cascades messages, mock transactions, disputes, dispute evidence)...');
  const result = await prisma.deal.deleteMany({});
  console.log(`\nDone. Purged ${result.count} deal(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
