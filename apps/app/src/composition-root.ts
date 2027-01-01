import path from "node:path";
import { AiCallFailure, ClaudeCliProvider, FakeAiProvider, loadCliConfig, type AiProvider, type CliConfig } from "@app/ai-core";
import { AnthropicApiProvider, DEFAULT_MAX_OUTPUT_TOKENS, type AnthropicApiProviderOptions, type FetchLike } from "@app/ai-core/anthropic-api";
import {
  AiTranslator,
  CachingTranslator,
  ClaudeCliTranslator,
  FakeTranslator,
  TranslationFailure,
  claudeCliEngineVersion,
  type CachingObserver,
  type TranslationCache,
  type Translator,
} from "@app/core-translate";
import { systemClock, type Clock } from "./shared/ports/clock.port.ts";
import { HttpSlackGateway } from "./tools/slack-catchup/contexts/catchup/infrastructure/slack-http/http-slack-gateway.ts";
import type { SlackGateway } from "./tools/slack-catchup/shared/ports/slack-gateway.port.ts";
import type { CatchupAi, CatchupAiFailureReason, CatchupCredentialReason } from "./tools/slack-catchup/contexts/catchup/application/catchup-ai.port.ts";
import { gatewayLockVerdict } from "./tools/slack-catchup/contexts/catchup/domain/gateway-lock.ts";
import type { CurrentAiGateway } from "./tools/slack-catchup/contexts/catchup/application/current-ai-gateway.port.ts";
import { readConfirmedGateway, SourceSettings } from "./tools/slack-catchup/contexts/catchup/application/source-settings.ts";
import { SqliteAllowedWorkspaceRepository } from "./tools/slack-catchup/contexts/catchup/infrastructure/sqlite-allowed-workspace-repository.ts";
import { SqliteSlackConnectionRepository } from "./tools/slack-catchup/contexts/catchup/infrastructure/sqlite-slack-connection-repository.ts";
import { SlackConnections } from "./tools/slack-catchup/contexts/catchup/application/slack-connections.ts";
import { SlackCredentials, type SlackConnectionDeps } from "./tools/slack-catchup/contexts/catchup/application/slack-credentials.ts";
import { CatchupChannels } from "./tools/slack-catchup/contexts/catchup/application/catchup-channels.ts";
import { CATCHUP_MEMO_TOPIC, MemoRuns } from "./tools/slack-catchup/contexts/catchup/application/memo-runs.ts";
import type { MemoAiSource } from "./tools/slack-catchup/contexts/catchup/application/memo-ai-source.port.ts";
import { SqliteMemoRepository } from "./tools/slack-catchup/contexts/catchup/infrastructure/sqlite-memo-repository.ts";
import type { CatchupMemosApiDeps } from "./tools/slack-catchup/http/catchup-memos-api.ts";
import { fakeCatchupAnswer } from "./tools/slack-catchup/test-harness/fake-catchup-answer.ts";
import { abortableWait } from "./tools/slack-catchup/contexts/catchup/infrastructure/abortable-wait.ts";
import type { CatchupChannelsApiDeps } from "./tools/slack-catchup/http/catchup-channels-api.ts";
import type { SlackConnectionApiDeps } from "./tools/slack-catchup/http/slack-connection-api.ts";
import { FAKE_SLACK_WORKSPACES, FakeSlackGateway } from "./tools/slack-catchup/test-harness/fake-slack-gateway.ts";
import { FakeCatchupAiControl } from "./tools/slack-catchup/test-harness/fake-catchup-ai.ts";
import type { SlackCatchupHarnessDeps } from "./tools/slack-catchup/test-harness/routes.ts";
import type { SlackCatchupApiDeps } from "./tools/slack-catchup/http/slack-catchup-api.ts";
import type { SlackMemoTrialRuntimeFactory, TrialAiCheck, TrialOpenResult } from "./tools/slack-catchup/cli/slack-memo-trial/trial-runtime.ts";
import type { GitHubGateway } from "./tools/translator/shared/ports/github-gateway.port.ts";
import { ToastFailure, type Notifier } from "./tools/translator/shared/ports/notifier.port.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";
import { SqliteSettingStore } from "./shared/infrastructure/sqlite/sqlite-setting-store.ts";
import type { SettingStore } from "./shared/ports/setting-store.port.ts";
import { SqliteTranslationCache } from "./tools/translator/contexts/translation/infrastructure/sqlite-translation-cache.ts";
import { InProcessEventBus } from "./shared/infrastructure/events/in-process-event-bus.ts";
import { classifyStorageFailure } from "./shared/infrastructure/sqlite/storage-error.ts";
import { SqliteUnitOfWork } from "./shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { PollCycle, type PollProjectConfig } from "./tools/translator/contexts/tracking/application/poll-cycle.ts";
import { SqliteTrackingRepository } from "./tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { FakeGitHub, RecordingNotifier } from "./tools/translator/test-harness/fakes.ts";
import { ControllableClock } from "./shared/testing/controllable-clock.ts";
import { CONFIG_FILE_NAME, type AppConfig } from "./shared/infrastructure/app-config.ts";
import { DEFAULT_TRANSLATION_API_LIMITS, readTranslationApiLimits, type TranslationApiLimits } from "./shared/infrastructure/translation-api-limits.ts";
import { readFileSync } from "node:fs";
import { createAppAddresses, LOOPBACK_MODE, type AppAddresses, type NetworkMode } from "./shared/infrastructure/network-mode.ts";
import { GhCliGateway } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import type { GhCliConfig } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-runner.ts";
import { PollScheduler } from "./tools/translator/contexts/tracking/application/poll-scheduler.ts";
import { IndexContentMentions } from "./tools/translator/contexts/tracking/application/index-content-mentions.ts";
import { StartClosedSince } from "./tools/translator/contexts/tracking/application/start-closed-since.ts";
import { SettingEngineRunRecordStore } from "./tools/translator/contexts/translation/infrastructure/setting-engine-run-record-store.ts";
import { PollRecorder } from "./tools/translator/contexts/tracking/application/poll-recorder.ts";
import { SettingPollRecordStore } from "./tools/translator/contexts/tracking/infrastructure/setting-poll-record-store.ts";
import { EnqueueOnContentChanged } from "./tools/translator/contexts/translation/application/enqueue-on-content-changed.ts";
import { HoldJobsOnBoardScan } from "./tools/translator/contexts/translation/application/hold-jobs-on-board-scan.ts";
import { PurgeTranslationsOnProjectRemoved } from "./tools/translator/contexts/translation/application/purge-translations-on-project-removed.ts";
import { TranslationWorker } from "./tools/translator/contexts/translation/application/translation-worker.ts";
import type { TranslationEngineSelector } from "./tools/translator/contexts/translation/application/translation-engine-selector.port.ts";
import type { JobKeyCheck } from "./tools/translator/contexts/translation/application/job-key-check.port.ts";
import type { AccountNames } from "./tools/translator/shared/ports/account-names.port.ts";
import type { JobKeySource, TranslationRequester } from "./tools/translator/contexts/translation/domain/translation-job.ts";
import { API_CONFIGURED_MODEL_PREFIX, apiEngineVersion } from "./tools/translator/contexts/translation/domain/engine-version.ts";
import { DEFAULT_RETRY_POLICY } from "./tools/translator/contexts/translation/domain/retry-decision.ts";
import { cliConcurrency } from "./tools/translator/contexts/translation/infrastructure/cli-concurrency.ts";
import { SqliteTranslationJobRepository } from "./tools/translator/contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { TrackingIssueContentReader } from "./tools/translator/contexts/translation/infrastructure/tracking-issue-content-reader.ts";
import { ScriptedTranslator } from "./tools/translator/test-harness/scripted-translator.ts";
import { EngineCallLog, RecordingEngine } from "./tools/translator/test-harness/recording-engine.ts";
import { LoadIssueOnDemand, type LoadIssueResult, type OpenIssueResult } from "./tools/translator/contexts/tracking/application/load-issue-on-demand.ts";
import { formatLoadIssueLine } from "./tools/translator/contexts/tracking/application/load-issue-line.ts";
import { formatOpenIssueLine } from "./tools/translator/contexts/tracking/application/open-issue-line.ts";
import { TranslateNow } from "./tools/translator/contexts/translation/application/translate-now.ts";
import { CancelIssueTranslation } from "./tools/translator/contexts/translation/application/cancel-issue-translation.ts";
import { PauseQueue, ResumeQueue } from "./tools/translator/contexts/translation/application/pause-queue.ts";
import { RetryFailedJob } from "./tools/translator/contexts/translation/application/retry-failed-job.ts";
import { SettingQueuePauseStore } from "./tools/translator/contexts/translation/infrastructure/setting-queue-pause-store.ts";
import type { QueuePauseStore } from "./tools/translator/contexts/translation/application/queue-pause-store.port.ts";
import { MarkAllRead, MarkIssueRead, MarkIssueUnread } from "./tools/translator/contexts/tracking/application/mark-read.ts";
import { RelistenIssue } from "./tools/translator/contexts/tracking/application/relisten-issue.ts";
import { MarkIssueInterested, RemoveIssueInterest } from "./tools/translator/contexts/tracking/application/issue-interest.ts";
import { PinInboxIssue, UnpinInboxIssue } from "./tools/translator/contexts/tracking/application/inbox-pin.ts";
import { AdoptLocalViewingProject } from "./tools/translator/contexts/tracking/application/adopt-local-viewing-project.ts";
import { StartViewerReadState } from "./tools/translator/contexts/tracking/application/start-viewer-read-state.ts";
import { UnlistenOnTranslationCancelled } from "./tools/translator/contexts/tracking/application/unlisten-on-translation-cancelled.ts";
import { MarkUnreadOnTranslationReady } from "./tools/translator/contexts/tracking/application/mark-unread-on-translation-ready.ts";
import { MarkUnreadOnAssigneesAdded } from "./tools/translator/contexts/tracking/application/mark-unread-on-assignees-added.ts";
import type { GitHubLoginOwners } from "./tools/translator/contexts/tracking/application/github-login-owners.port.ts";
import { BacklogQuery } from "./tools/translator/queries/backlog.ts";
import { IssueListQuery } from "./tools/translator/queries/issue-list.ts";
import { ViewingProjectQuery } from "./tools/translator/queries/viewing-project.ts";
import { UnreadQuery } from "./tools/translator/queries/unread.ts";
import { IssuePageQuery } from "./tools/translator/queries/issue-page.ts";
import { IssueSubIssuesQuery } from "./tools/translator/queries/issue-sub-issues.ts";
import { QueueQuery } from "./tools/translator/queries/queue.ts";
import { StatusQuery } from "./tools/translator/queries/status.ts";
import type { TranslatorApiDeps, TranslatorQueries } from "./tools/translator/http/translator-api.ts";
import { AddSticky } from "./tools/todo/contexts/task-board/application/add-sticky.ts";
import { ChooseForToday } from "./tools/todo/contexts/task-board/application/choose-for-today.ts";
import { PlaceTodayItem } from "./tools/todo/contexts/task-board/application/place-today-item.ts";
import { EditSticky } from "./tools/todo/contexts/task-board/application/edit-sticky.ts";
import { RenameTask } from "./tools/todo/contexts/task-board/application/rename-task.ts";
import { SetStickyDeleted } from "./tools/todo/contexts/task-board/application/set-sticky-deleted.ts";
import { PlaceSticky } from "./tools/todo/contexts/task-board/application/place-sticky.ts";
import { PlaceTask } from "./tools/todo/contexts/task-board/application/place-task.ts";
import { SetTaskDeleted } from "./tools/todo/contexts/task-board/application/set-task-deleted.ts";
import { AddTask } from "./tools/todo/contexts/task-board/application/add-task.ts";
import { GetBoard } from "./tools/todo/contexts/task-board/application/get-board.ts";
import { CountOpenToday } from "./tools/todo/contexts/task-board/application/count-open-today.ts";
import { MoveSticky } from "./tools/todo/contexts/task-board/application/move-sticky.ts";
import { SetBoardLayout } from "./tools/todo/contexts/task-board/application/set-board-layout.ts";
import { OpenChildSticky } from "./tools/todo/contexts/task-board/application/open-child-sticky.ts";
import { SetTaskDone } from "./tools/todo/contexts/task-board/application/set-task-done.ts";
import { SetDue } from "./tools/todo/contexts/task-board/application/set-due.ts";
import { SetImportant } from "./tools/todo/contexts/task-board/application/set-important.ts";
import { SetDoing } from "./tools/todo/contexts/task-board/application/set-doing.ts";
import { SqliteTaskBoardRepository } from "./tools/todo/contexts/task-board/infrastructure/sqlite-task-board-repository.ts";
import { SqliteSignalRepository } from "./tools/todo/contexts/task-board/infrastructure/sqlite-signal-repository.ts";
import { SqliteTodayRepository } from "./tools/todo/contexts/task-board/infrastructure/sqlite-today-repository.ts";
import { TODO_BOARD_TOPIC, TODO_TOOL, type TodoApiDeps } from "./tools/todo/http/todo-api.ts";
import { WORKLOG_ASSISTANT_TOOL, type WorklogAssistantApiDeps } from "./tools/worklog-assistant/http/worklog-assistant-api.ts";
import type { JiraGateway } from "./tools/worklog-assistant/shared/ports/jira-gateway.port.ts";
import { isJiraIssueKey, jiraBrowseUrlOf } from "./tools/worklog-assistant/contexts/worklog/domain/jira-issue-key.ts";
import { GetJiraSetup, readCurrentJira, SetJiraBaseUrl } from "./tools/worklog-assistant/contexts/worklog/application/jira-setup.ts";
import { ListAccounts } from "./contexts/identity-access/application/list-accounts.ts";
import type { AppAccountNames } from "./tools/worklog-assistant/contexts/worklog/application/app-account-names.port.ts";
import { CheckJiraConnection } from "./tools/worklog-assistant/contexts/worklog/application/check-jira-connection.ts";
import { DeleteJiraToken, GetJiraConnection, SaveJiraToken } from "./tools/worklog-assistant/contexts/worklog/application/jira-connection.ts";
import { JiraCredentials, type JiraConnectionDeps } from "./tools/worklog-assistant/contexts/worklog/application/jira-credentials.ts";
import { ListJiraLinks, RemoveJiraLink } from "./tools/worklog-assistant/contexts/worklog/application/jira-links.ts";
import { AnswerQuestion } from "./tools/worklog-assistant/contexts/worklog/application/answer-question.ts";
import { SetDayOff } from "./tools/worklog-assistant/contexts/worklog/application/day-off.ts";
import { ReadMyWorklogs } from "./tools/worklog-assistant/contexts/worklog/application/read-my-worklogs.ts";
import { ReadWorklogCalendar } from "./tools/worklog-assistant/contexts/worklog/application/read-worklog-calendar.ts";
import { ShortDayTracker, WORKLOG_REMINDER_TOPIC } from "./tools/worklog-assistant/contexts/worklog/application/short-day-tracker.ts";
import { ReadWorklogReminder, SetReminderTimes } from "./tools/worklog-assistant/contexts/worklog/application/worklog-reminder.ts";
import { SqliteReminderTimeRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-reminder-time-repository.ts";
import { GetRuleSet } from "./tools/worklog-assistant/contexts/logging-rules/application/get-rule-set.ts";
import { ListRuleSets } from "./tools/worklog-assistant/contexts/logging-rules/application/list-rule-sets.ts";
import { ActivateRuleSet, CreateRuleSet, DeleteRuleSet, RenameRuleSet } from "./tools/worklog-assistant/contexts/logging-rules/application/manage-rule-sets.ts";
import { SaveRuleSet } from "./tools/worklog-assistant/contexts/logging-rules/application/save-rule-set.ts";
import { GetRuleSetShare, ShareRuleSet, UnshareRuleSet } from "./tools/worklog-assistant/contexts/logging-rules/application/share-rule-set.ts";
import { CopySharedRuleSet, GetSharedRuleSet, ListSharedRuleSets } from "./tools/worklog-assistant/contexts/logging-rules/application/shared-rule-sets.ts";
import type { ShareOwnerDirectory } from "./tools/worklog-assistant/contexts/logging-rules/application/share-owner-directory.port.ts";
import { ReviewInstruction } from "./tools/worklog-assistant/contexts/logging-rules/application/review-instruction.ts";
import type { InstructionReviewAi } from "./tools/worklog-assistant/contexts/logging-rules/application/instruction-review-ai.port.ts";
import { SqliteRuleSetRepository } from "./tools/worklog-assistant/contexts/logging-rules/infrastructure/sqlite-rule-set-repository.ts";
import { ReminderAutoRefreshSwitch } from "./tools/worklog-assistant/test-harness/reminder-auto-refresh.ts";
import { ReadRuleSetSnapshot } from "./tools/worklog-assistant/contexts/logging-rules/application/read-rule-set-snapshot.ts";
import type { RuleSetSnapshot } from "./tools/worklog-assistant/contexts/logging-rules/domain/rule-set.ts";
import type { ActiveRuleSetReader } from "./tools/worklog-assistant/contexts/worklog/application/active-rule-set-reader.port.ts";
import type { RuleSetVersionReader } from "./tools/worklog-assistant/contexts/worklog/application/rule-set-version-reader.port.ts";
import type { DraftRuleSet } from "./tools/worklog-assistant/contexts/worklog/domain/worklog-draft.ts";
import type { DraftAiFailureReason, DraftAssistantAi } from "./tools/worklog-assistant/contexts/worklog/application/draft-assistant-ai.port.ts";
import type { AiKeySource, SharedKeyFeatureId } from "./contexts/ai-secrets/domain/secret-state.ts";
import { GetChat, StartNewChat } from "./tools/worklog-assistant/contexts/worklog/application/chat-thread.ts";
import { DismissAutoLogHint, ReadAutoLogSchedule, SetAutoLogSchedule } from "./tools/worklog-assistant/contexts/worklog/application/auto-log-schedule.ts";
import { AutoLogClaims } from "./tools/worklog-assistant/contexts/worklog/application/auto-log-claims.ts";
import { AutoLogLoop } from "./tools/worklog-assistant/contexts/worklog/application/auto-log-loop.ts";
import { AutoLogResults } from "./tools/worklog-assistant/contexts/worklog/application/auto-log-results.ts";
import { RunAutoLog } from "./tools/worklog-assistant/contexts/worklog/application/run-auto-log.ts";
import { SqliteAutoLogRunRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-auto-log-run-repository.ts";
import { ConfirmNotLogged } from "./tools/worklog-assistant/contexts/worklog/application/confirm-not-logged.ts";
import { DraftBatchWriter } from "./tools/worklog-assistant/contexts/worklog/application/draft-batch-writer.ts";
import { HoldDraftEntries } from "./tools/worklog-assistant/contexts/worklog/application/hold-draft-entries.ts";
import { JiraReadCache } from "./tools/worklog-assistant/contexts/worklog/application/jira-read-cache.ts";
import { UndoAutoLog } from "./tools/worklog-assistant/contexts/worklog/application/undo-auto-log.ts";
import { PreviewAutoLog } from "./tools/worklog-assistant/contexts/worklog/application/preview-auto-log.ts";
import { SqliteAutoLogScheduleRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-auto-log-schedule-repository.ts";
import { MoveDraftEntries } from "./tools/worklog-assistant/contexts/worklog/application/move-draft-entries.ts";
import { GetDraftDay, SaveDraftDay } from "./tools/worklog-assistant/contexts/worklog/application/save-draft-day.ts";
import { SendChatMessage } from "./tools/worklog-assistant/contexts/worklog/application/send-chat-message.ts";
import { LogBatchGate } from "./tools/worklog-assistant/contexts/worklog/application/log-batch-gate.ts";
import { MoveLoggedWorklog } from "./tools/worklog-assistant/contexts/worklog/application/move-logged-worklog.ts";
import { PreviewLogBatch } from "./tools/worklog-assistant/contexts/worklog/application/preview-log-batch.ts";
import { CheckRuleTickets } from "./tools/worklog-assistant/contexts/worklog/application/check-rule-tickets.ts";
import { ReadTicketTitles } from "./tools/worklog-assistant/contexts/worklog/application/read-ticket-titles.ts";
import { LogDraftBatch } from "./tools/worklog-assistant/contexts/worklog/application/log-draft-batch.ts";
import { DeleteEditExample, ListEditExamples } from "./tools/worklog-assistant/contexts/worklog/application/edit-examples.ts";
import { SqliteLoggedWorklogRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-logged-worklog-repository.ts";
import { SqliteEditExampleRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-edit-example-repository.ts";
import { SqliteChatRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-chat-repository.ts";
import { SqliteDraftRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-draft-repository.ts";
import { WorklogAiScript } from "./tools/worklog-assistant/test-harness/worklog-ai-script.ts";
import type { EditExampleSeedDeps } from "./tools/worklog-assistant/test-harness/edit-example-seed.ts";
import { usernameKeyOf } from "./contexts/identity-access/domain/username.ts";
import { SqliteDayOffRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-day-off-repository.ts";
import { SqliteJiraConnectionRepository } from "./tools/worklog-assistant/contexts/worklog/infrastructure/sqlite-jira-connection-repository.ts";
import { CheckJiraServer } from "./tools/worklog-assistant/contexts/worklog/application/check-jira-server.ts";
import { HttpJiraGateway } from "./tools/worklog-assistant/contexts/worklog/infrastructure/jira-http/http-jira-gateway.ts";
import { FakeJiraGateway } from "./tools/worklog-assistant/test-harness/fake-jira-gateway.ts";
import { readBuildInfo, type BuildInfo } from "./shared/infrastructure/build-info.ts";
import { HarnessBackupStatus } from "./test-harness/harness-backup-status.ts";
import { PeriodicBackup } from "./shared/infrastructure/backup/periodic-backup.ts";
import type { BackupStatus } from "./shared/infrastructure/backup/backup-status.ts";
import { SqliteDatabaseBackup } from "./shared/infrastructure/sqlite/sqlite-database-backup.ts";
import { HarnessBuildInfo } from "./test-harness/harness-build-info.ts";
import { OnboardingQuery } from "./tools/translator/queries/onboarding.ts";
import { EnvironmentChecks } from "./tools/translator/contexts/operations/application/environment-checks.ts";
import type { AiProviderProbe } from "./tools/translator/contexts/operations/application/ai-provider-probe.port.ts";
import type { AiApiCheck } from "./tools/translator/contexts/operations/domain/environment-report.ts";
import { createLoggedEnvironmentCheck } from "./tools/translator/contexts/operations/application/logged-environment-check.ts";
import { ClaudeCliConfigProbe } from "./tools/translator/contexts/operations/infrastructure/claude-cli-config-probe.ts";
import { ScriptedClaudeCliProbe } from "./tools/translator/test-harness/scripted-claude-cli-probe.ts";
import type { ConfiguredProjects } from "./tools/translator/contexts/tracking/application/configured-projects.port.ts";
import { SqliteConfiguredProjects } from "./tools/translator/contexts/tracking/infrastructure/sqlite-configured-projects.ts";
import { PollRound } from "./tools/translator/contexts/tracking/application/poll-round.ts";
import type { HarnessProjects } from "./tools/translator/test-harness/harness-projects.ts";
import { SyncConfiguredProjects } from "./tools/translator/contexts/tracking/application/sync-configured-projects.ts";
import { SelectViewingProject } from "./tools/translator/contexts/tracking/application/select-viewing-project.ts";
import { SaveClaimableStatuses } from "./tools/translator/contexts/tracking/application/save-claimable-statuses.ts";
import { SaveBacklogFilter } from "./tools/translator/contexts/tracking/application/save-backlog-filter.ts";
import { AddProject, type AddProjectResult } from "./tools/translator/contexts/tracking/application/add-project.ts";
import { InspectProject, type InspectProjectResult } from "./tools/translator/contexts/tracking/application/inspect-project.ts";
import { SettingMemberProjectOwners } from "./tools/translator/contexts/tracking/infrastructure/setting-member-project-owners.ts";
import type { MemberProjectOwners } from "./tools/translator/contexts/tracking/application/member-project-owners.port.ts";
import { SetMemberProjectOwners } from "./tools/translator/contexts/tracking/application/set-member-project-owners.ts";
import { formatAddLine, formatCloseRuleInspectLine, formatCloseRuleLine, formatInspectLine, formatRemoveLine, formatBoardScanLine, formatRestrictedLine, formatSelfGrantLine, type RevokedCounts } from "./tools/translator/contexts/tracking/application/projects-line.ts";
import { SelfGrantProject, type SelfGrantProjectResult } from "./tools/translator/contexts/tracking/application/self-grant-project.ts";
import type { CachedTranslations } from "./tools/translator/contexts/tracking/application/cached-translations.port.ts";
import { CleanIssueContents } from "./tools/translator/contexts/tracking/application/clean-issue-contents.ts";
import { ContentCleanupLoop } from "./tools/translator/contexts/tracking/application/content-cleanup-loop.ts";
import { formatCleanupRuleLine } from "./tools/translator/contexts/tracking/application/content-cleanup-line.ts";
import { FindCleanableIssues } from "./tools/translator/contexts/tracking/application/find-cleanable-issues.ts";
import type { IssueTranslations } from "./tools/translator/contexts/tracking/application/issue-translations.port.ts";
import { SetContentCleanup } from "./tools/translator/contexts/tracking/application/set-content-cleanup.ts";
import { SettingContentCleanupStore } from "./tools/translator/contexts/tracking/infrastructure/setting-content-cleanup-store.ts";
import { DropTranslationsOnContentsCleaned } from "./tools/translator/contexts/translation/application/drop-translations-on-contents-cleaned.ts";
import { ContentCleanupQuery } from "./tools/translator/queries/content-cleanup.ts";
import { SetBoardScan } from "./tools/translator/contexts/tracking/application/set-board-scan.ts";
import { SetProjectRestricted } from "./tools/translator/contexts/tracking/application/set-project-restricted.ts";
import { ChangeCloseRule } from "./tools/translator/contexts/tracking/application/change-close-rule.ts";
import { InspectCloseRule } from "./tools/translator/contexts/tracking/application/inspect-close-rule.ts";
import { PreviewProjectRemoval, RemoveProject } from "./tools/translator/contexts/tracking/application/remove-project.ts";
import { AdvanceProjectActivitySeen } from "./tools/translator/contexts/tracking/application/advance-project-activity-seen.ts";
import type { ProjectAudience } from "./tools/translator/contexts/tracking/application/project-audience.port.ts";
import type { ProjectActivitySeen } from "./tools/translator/contexts/tracking/application/project-activity-seen.port.ts";
import { ProjectManageQuery } from "./tools/translator/queries/project-manage.ts";
import { SqliteProjectActivitySeen } from "./tools/translator/contexts/tracking/infrastructure/sqlite-project-activity-seen.ts";
import { formatProjectsSyncLine } from "./tools/translator/contexts/tracking/application/projects-sync-line.ts";
import type { PollRecordStore } from "./tools/translator/contexts/tracking/application/poll-record-store.port.ts";
import type { EngineRunRecordStore } from "./tools/translator/contexts/translation/application/engine-run-record-store.port.ts";
import type { TrackingRepository } from "./tools/translator/contexts/tracking/application/tracking-repository.port.ts";
import type { TranslationJobRepository } from "./tools/translator/contexts/translation/application/translation-job-repository.port.ts";
import type { UnitOfWork } from "./shared/ports/unit-of-work.port.ts";
import { DropToastsOnProjectRemoved } from "./tools/translator/contexts/notification/application/drop-toasts-on-project-removed.ts";
import { RecordToastOnTranslationReady } from "./tools/translator/contexts/notification/application/record-toast-on-translation-ready.ts";
import { ToastDispatcher } from "./tools/translator/contexts/notification/application/toast-dispatcher.ts";
import { IssueToastContentReader } from "./tools/translator/contexts/notification/infrastructure/issue-toast-content-reader.ts";
import { PowerShellToastNotifier } from "./tools/translator/contexts/notification/infrastructure/powershell-toast/powershell-toast-notifier.ts";
import { SqliteToastRepository } from "./tools/translator/contexts/notification/infrastructure/sqlite-toast-repository.ts";
import { UnsupportedPlatformNotifier } from "./tools/translator/contexts/notification/infrastructure/unsupported-platform-notifier.ts";
import type { IdentityApiDeps } from "./server/identity/identity-deps.ts";
import { PushHub, SESSION_TOPIC, type PushHubOptions } from "./server/push/push-hub.ts";
import { pushHarness, type PushHarness } from "./test-harness/push.ts";
import { HarnessNetwork } from "./test-harness/network.ts";
import { aiSecretsHarness, type AiSecretsHarness } from "./test-harness/ai-secrets.ts";
import type { AiCredentialSource, ResolvedAiCredential } from "./contexts/ai-secrets/application/ai-credential-source.port.ts";
import type { AiProviderId } from "./contexts/ai-secrets/domain/ai-provider.ts";
import type { AiGatewayModels } from "./contexts/ai-secrets/application/ai-gateway-models.port.ts";
import { AiProviderSetting } from "./contexts/ai-secrets/application/ai-provider-setting.ts";
import { GetSharedKeyScope, SetSharedKeyScope, SharedKeyScopeSetting } from "./contexts/ai-secrets/application/shared-key-scope.ts";
import { GetAiProvider, SelectAiProvider } from "./contexts/ai-secrets/application/ai-provider.ts";
import { DeleteAppAiKey, DeleteUserAiKey, GetAiKeyInUse, GetAiSettings, GetUserAiKey, ReadAiSecretsState, ResolveAiCredential, ResolveUserAiCredential, SaveAiBaseUrl, SaveAppAiKey, SaveUserAiKey, type AiSecretsDeps } from "./contexts/ai-secrets/application/ai-secrets.ts";
import { CheckAiConnection, CheckUserAiConnection, type AiConnectionCheck } from "./contexts/ai-secrets/application/check-ai-connection.ts";
import type { UserAiCredentialSource } from "./contexts/ai-secrets/application/user-ai-credential-source.port.ts";
import type { MasterKeyStore } from "./shared/ports/master-key-store.port.ts";
import type { SecretCipher } from "./shared/ports/secret-cipher.port.ts";
import { AesGcmSecretCipher } from "./shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { AnthropicApiGatewayModels } from "./contexts/ai-secrets/infrastructure/anthropic-api-gateway-models.ts";
import { FakeAiGateway } from "./contexts/ai-secrets/infrastructure/fake-ai-gateway.ts";
import { baseUrlFingerprint } from "./contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { FileMasterKeyStore } from "./shared/infrastructure/secrets/file-master-key-store.ts";
import { InMemoryMasterKeyStore } from "./shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { SqliteAiSecretRepository } from "./contexts/ai-secrets/infrastructure/sqlite-ai-secret-repository.ts";
import { MasterKeyStoreError } from "./shared/ports/master-key-store.port.ts";
import { APP_OWNER } from "./contexts/ai-secrets/domain/ai-key.ts";
import { ExistingDatabaseError, openExistingDatabase } from "./shared/infrastructure/sqlite/open-existing-database.ts";
import { StorageError } from "./shared/infrastructure/sqlite/storage-error.ts";
import type { ParityOpenResult, ParityRuntimeFactory, ParityTranslators, ParityTranslatorsInput } from "./tools/translator/cli/translate-parity/parity-runtime.ts";
import type { AiSettingsApiDeps } from "./server/ai/ai-settings-api.ts";
import type { AccountAiKeyApiDeps } from "./server/ai/account-ai-key-api.ts";
import type { ChangeSignals } from "./shared/ports/change-signals.port.ts";
import { SIGNAL_ENVIRONMENT_CHECKED, SIGNAL_ISSUE_AND_QUEUE, SIGNAL_POLL_ROUND, SIGNAL_TRANSLATION_READY, TRANSLATOR_TOPICS } from "./tools/translator/shared/change-topics.ts";
import { createPushResolver } from "./server/push/push-subject.ts";
import { RequestRateMeter } from "./server/push/request-rate-meter.ts";
import { clientAddressOf } from "./server/identity/client-address.ts";
import { sessionCookieName } from "./server/identity/session-cookie.ts";
import { createServerGitHubLogin } from "./server/identity/server-github-login.ts";
import { createGitHubUserDirectory } from "./server/identity/github-user-directory.ts";
import { GetGitHubLogin, GitHubLoginLookups, SetGitHubLogin } from "./contexts/identity-access/application/github-login.ts";
import type { GitHubUserDirectory } from "./contexts/identity-access/application/github-user-directory.port.ts";
import { SqliteGitHubLoginCheckRepository } from "./contexts/identity-access/infrastructure/sqlite-github-login-check-repository.ts";
import { SqliteMatchedGitHubLogins } from "./contexts/identity-access/infrastructure/sqlite-matched-github-logins.ts";
import { viewerIdOf } from "./contexts/identity-access/domain/session.ts";
import { AuthState } from "./contexts/identity-access/application/auth-state.ts";
import { ChangePassword } from "./contexts/identity-access/application/change-password.ts";
import { LogIn } from "./contexts/identity-access/application/log-in.ts";
import { LogOut } from "./contexts/identity-access/application/log-out.ts";
import { LoginThrottle, SignupThrottle } from "./contexts/identity-access/application/login-throttle.ts";
import type { PasswordHasher } from "./contexts/identity-access/application/password-hasher.port.ts";
import { ReadUserAccess } from "./contexts/identity-access/application/read-user-access.ts";
import { decideRouteAccess } from "./contexts/identity-access/domain/tool-access.ts";
import { SetUserAccess } from "./contexts/identity-access/application/set-user-access.ts";
import { ChangeRole } from "./contexts/identity-access/application/change-role.ts";
import { ChangeUsername } from "./contexts/identity-access/application/change-username.ts";
import { ListMembers } from "./contexts/identity-access/application/list-members.ts";
import { LockAccount, UnlockAccount } from "./contexts/identity-access/application/lock-account.ts";
import { ResetMemberPassword } from "./contexts/identity-access/application/reset-member-password.ts";
import { ResetPassword } from "./contexts/identity-access/application/reset-password.ts";
import { SetMemberAccess } from "./contexts/identity-access/application/set-member-access.ts";
import { GrantToolToMembers } from "./contexts/identity-access/application/grant-tool-to-members.ts";
import { CryptoTemporaryPasswords } from "./contexts/identity-access/infrastructure/crypto-temporary-passwords.ts";
import type { MemberApiDeps } from "./server/identity/member-api.ts";
import { CreateInvite, ListGrantableTools, ListInvites, StopInvite } from "./contexts/identity-access/application/invites.ts";
import { CryptoInviteTokens } from "./contexts/identity-access/infrastructure/crypto-invite-tokens.ts";
import { SqliteInviteRepository } from "./contexts/identity-access/infrastructure/sqlite-invite-repository.ts";
import { createGrantableProjectCatalog, type TrackedProjectSource } from "./server/identity/grantable-project-catalog.ts";
import type { InviteApiDeps } from "./server/identity/invite-api.ts";
import type { InviteSignupApiDeps } from "./server/identity/invite-signup-api.ts";
import { GetInvitePreview, SignUpWithInvite } from "./contexts/identity-access/application/sign-up-with-invite.ts";
import { SqliteUserAccessRepository } from "./contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { GrantProjectToAdder } from "./contexts/identity-access/application/grant-project-to-adder.ts";
import { RevokeRemovedProject } from "./contexts/identity-access/application/revoke-removed-project.ts";
import { ReadProjectAudience } from "./contexts/identity-access/application/read-project-audience.ts";
import { GRANTABLE_TOOLS, isAdminOnlyTool, KNOWN_TOOLS, MEMBER_TRANSLATE_AI_FEATURE, SHARED_KEY_FEATURES, SLACK_CATCHUP_AI_FEATURE, USAGE_TOOLS, WHATS_NEW_TOOLS, WORKLOG_AI_FEATURE } from "./server/tool-catalog.ts";
import { ResolveSession } from "./contexts/identity-access/application/resolve-session.ts";
import type { ServerGitHubLogin } from "./contexts/identity-access/application/server-github-login.port.ts";
import type { SessionRepository } from "./contexts/identity-access/application/session-repository.port.ts";
import type { SessionTokens } from "./contexts/identity-access/application/session-tokens.port.ts";
import { SetUpFirstAdmin } from "./contexts/identity-access/application/set-up-first-admin.ts";
import type { UserAccountRepository } from "./contexts/identity-access/application/user-account-repository.port.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "./contexts/identity-access/infrastructure/scrypt-password-hasher.ts";
import { CryptoSessionTokens } from "./contexts/identity-access/infrastructure/session-tokens.ts";
import { SqliteSessionRepository } from "./contexts/identity-access/infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import type { Context } from "hono";
import { ClientAddressOverride, identityHarness, type IdentityHarness } from "./test-harness/identity.ts";
import { FakeWhatsNewBatchDir, whatsNewHarness, type WhatsNewHarness } from "./test-harness/whats-new.ts";
import type { WhatsNewApiDeps } from "./server/whats-new/whats-new-api.ts";
import type { MessagesApiDeps } from "./server/messaging/messages-api.ts";
import { MESSAGES_TOPIC } from "./contexts/messaging/application/messages-topic.ts";
import { MyMessages } from "./contexts/messaging/application/my-messages.ts";
import { RecallMessage } from "./contexts/messaging/application/recall-message.ts";
import type { RecipientDirectory } from "./contexts/messaging/application/recipient-directory.port.ts";
import { ListAudiences, SendMessage } from "./contexts/messaging/application/send-message.ts";
import { SentMessages } from "./contexts/messaging/application/sent-messages.ts";
import { SqliteMessageRepository } from "./contexts/messaging/infrastructure/sqlite-message-repository.ts";
import { errorsHarness, type ErrorsHarness } from "./test-harness/errors.ts";
import { speedHarness, type SpeedHarness } from "./test-harness/speed.ts";
import { usageHarness, type UsageHarness } from "./test-harness/usage.ts";
import { RecordErrors } from "./contexts/monitoring/application/record-errors.ts";
import { MeasureMachine, TRANSLATE_WAIT } from "./contexts/monitoring/application/measure-machine.ts";
import { RecordSpeed } from "./contexts/monitoring/application/record-speed.ts";
import { SqliteSpeedRepository } from "./contexts/monitoring/infrastructure/sqlite-speed-repository.ts";
import { createSpeedWatch, type SpeedWatch } from "./server/monitoring/speed-watch.ts";
import { aiOutcomeOf } from "./shared/ai-outcome.ts";
import { NodeMachineProbe } from "./shared/infrastructure/machine/node-machine-probe.ts";
import { measuredCall, noExternalCalls, waitedCall, type ExternalCalls } from "./shared/ports/external-calls.port.ts";
import { measuredSlack } from "./tools/slack-catchup/contexts/catchup/infrastructure/slack-http/measured-slack.ts";
import { measuredGitHub } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/measured-github.ts";
import { measuredTranslator } from "./tools/translator/contexts/translation/infrastructure/measured-translator.ts";
import { SqliteErrorLogRepository } from "./contexts/monitoring/infrastructure/sqlite-error-log-repository.ts";
import { createErrorWatch, type ErrorApiDeps } from "./server/monitoring/error-api.ts";
import { GetErrorOverview, GetOngoingOutages, GetPersonErrors } from "./contexts/monitoring/application/error-overview.ts";
import type { ErrorOverviewApiDeps } from "./server/monitoring/error-overview-api.ts";
import { GetSpeedOverview } from "./contexts/monitoring/application/speed-overview.ts";
import { SpeedThresholdSetting } from "./contexts/monitoring/application/speed-thresholds.ts";
import type { TranslateQueue } from "./contexts/monitoring/application/translate-queue.port.ts";
import { AttentionBoard, GetAttention } from "./contexts/monitoring/application/attention.ts";
import type { BackupHealth } from "./contexts/monitoring/application/backup-health.port.ts";
import type { MachineNotifier } from "./contexts/monitoring/application/machine-notifier.port.ts";
import { NotifySevere } from "./contexts/monitoring/application/notify-severe.ts";
import type { AttentionApiDeps } from "./server/monitoring/attention-api.ts";
import type { IdleBoards } from "./contexts/monitoring/application/idle-boards.port.ts";
import { GetDataOverview, type BackupFilesSize } from "./contexts/monitoring/application/data-overview.ts";
import { SqliteStorageSizes } from "./shared/infrastructure/sqlite/sqlite-storage-sizes.ts";
import { backupFolderSize } from "./shared/infrastructure/backup/backup-folder-size.ts";
import { dataKindOf } from "./server/data-catalog.ts";
import type { DataOverviewApiDeps } from "./server/monitoring/data-overview-api.ts";
import type { UsageApiDeps } from "./server/monitoring/usage-api.ts";
import { SqliteBoardOpenLog } from "./tools/translator/contexts/tracking/infrastructure/sqlite-board-open-log.ts";
import { RecordBoardOpen } from "./tools/translator/contexts/tracking/application/record-board-open.ts";
import { IdleBoardsQuery } from "./tools/translator/queries/idle-boards.ts";
import { attentionHarness, type AttentionHarness } from "./test-harness/attention.ts";
import type { SpeedOverviewApiDeps } from "./server/monitoring/speed-overview-api.ts";
import { noErrorReporter, type ErrorReporter } from "./shared/ports/error-reporter.port.ts";
import { POLL_ROUND_FAILED, pollErrorOf } from "./tools/translator/contexts/tracking/application/poll-errors.ts";
import { watchJiraErrors } from "./tools/worklog-assistant/contexts/worklog/infrastructure/jira-http/jira-error-watch.ts";
import { RecordUsage } from "./contexts/monitoring/application/record-usage.ts";
import { GetUsageOverview } from "./contexts/monitoring/application/usage-overview.ts";
import { UsageThresholdSetting } from "./contexts/monitoring/application/usage-thresholds.ts";
import type { AccountDirectory } from "./contexts/monitoring/application/account-directory.port.ts";
import type { ToldLog } from "./contexts/monitoring/application/told-log.port.ts";
import type { UsageOverviewApiDeps } from "./server/monitoring/usage-overview-api.ts";
import type { ToolGrantDates } from "./contexts/identity-access/application/user-access-repository.port.ts";
import { SqliteUsageRepository } from "./contexts/monitoring/infrastructure/sqlite-usage-repository.ts";
import { WhatsNewCatalog } from "./contexts/whats-new/application/whats-new-catalog.ts";
import { whatsNewLoadLines } from "./contexts/whats-new/application/whats-new-line.ts";
import { GetMyUnseenWhatsNew, MarkWhatsNewSeen } from "./contexts/whats-new/application/my-whats-new.ts";
import type { AccountCreatedAtReader } from "./contexts/whats-new/application/account-created-at.port.ts";
import { readWhatsNewBatchDir, WHATS_NEW_BATCH_DIR } from "./contexts/whats-new/infrastructure/whats-new-files.ts";
import { SqliteWhatsNewSeenRepository } from "./contexts/whats-new/infrastructure/sqlite-whats-new-seen-repository.ts";

export type Queries = TranslatorQueries;

interface QueriesWiring {
  tracking: TrackingRepository;
  jobs: TranslationJobRepository;
  unitOfWork: UnitOfWork;
  environmentChecks: EnvironmentChecks;
  pollRecords: PollRecordStore;
  configuredProjects: ConfiguredProjects;
  engineRuns: EngineRunRecordStore;
  clock: Clock;
  pause: QueuePauseStore;
  /** `RetryPolicy.maxAttempts` của worker (hiện ở hàng đợi). */
  retryMaxAttempts: number;
  pollIntervalMin: number;
  ghHost: string;
  claudeCliConfigPath: string;
  /** Đường dẫn file log (Phần B); null khi không ghi file (fake, hoặc chưa lắp). */
  logFile: string | null;
  /** Đường dẫn tuyệt đối `config.json` (022); null khi không biết. */
  configFile: string | null;
  /** Thông tin bản dựng hiện trên `/status` (020a); fake đọc từ holder của harness mỗi lần. */
  buildInfo: () => BuildInfo;
  /** Số đo luồng đẩy cho `/status` (052). */
  pushMetrics: () => { connections: number; requestsPerSecond: number };
  /** (156) Lỗi của lần sao lưu định kỳ gần nhất (null = không lỗi); đọc mỗi request. */
  backupStatus: () => BackupStatus | null;
  /** Provider AI hiện tại cho `/status` (072): setting `ai.provider`, đọc mỗi request, không gọi mạng. */
  aiProvider: () => "claude-cli" | "anthropic-api";
  /** (116, D-5) Tên tài khoản của người yêu cầu job cho Hàng đợi (`translatorAccountNamesOf`). */
  accountNames: AccountNames;
  /** (120a, D-6) Người xem của board cho màn project (`translatorProjectAudienceOf`). */
  audience: ProjectAudience;
  /** (120a, D-7) Mốc đã xem màn project theo người xem. */
  seen: ProjectActivitySeen;
}

/** (116, D-5) Port `AccountNames` của translator nối tới kho tài khoản của Identity & Access: id không còn thì vắng. */
export function translatorAccountNamesOf(accounts: Pick<UserAccountRepository, "findById">): AccountNames {
  return {
    usernamesOf: (ids) => {
      const names = new Map<number, string>();
      for (const id of new Set(ids)) {
        const account = accounts.findById(id);
        if (account) names.set(id, account.username);
      }
      return names;
    },
  };
}

function buildQueries(w: QueriesWiring): Queries {
  return { issuePage: new IssuePageQuery(w), issueSubIssues: new IssueSubIssuesQuery(w), issueList: new IssueListQuery(w), viewingProject: new ViewingProjectQuery(w), backlog: new BacklogQuery(w), unread: new UnreadQuery(w), queue: new QueueQuery(w), status: new StatusQuery(w), onboarding: new OnboardingQuery(w), projectManage: new ProjectManageQuery(w) };
}

export interface Deps extends TranslatorApiDeps {
  /** Tài khoản, phiên, thiết lập admin (029): `server/identity/` dựng route và cổng phiên từ đây. */
  identity: IdentityApiDeps;
  /** Link mời của khu Quản trị (058): use case + địa chỉ gốc của link do server dựng. */
  invites: InviteApiDeps;
  /** Route công khai tạo tài khoản qua link mời (059). */
  inviteSignup: InviteSignupApiDeps;
  /** Màn Thành viên của khu Quản trị (033). */
  members: MemberApiDeps;
  /** Cài đặt AI của khu Quản trị (067): API admin của Kho bí mật AI. */
  aiSettings: AiSettingsApiDeps;
  /** Key AI cá nhân của người dùng hiện tại (073): `/api/account/ai-key*`, tool `app`. */
  accountAiKey: AccountAiKeyApiDeps;
  /** Worklog Assistant (088): địa chỉ Jira và Kiểm tra máy chủ Jira (`/api/worklog-assistant/*`). */
  worklogAssistant: WorklogAssistantApiDeps;
  /** 145: use case của Todo (context Task Board). */
  todo: TodoApiDeps;
  /** 173: cấu hình của admin (`/api/slack-catchup/admin/*`); 174: Kết nối Slack của người gọi (`/api/slack-catchup/connections`); 175: channel của người gọi (`…/channels`, `…/selection/check`); 176: memo của người gọi (`…/memos*`). */
  slackCatchup: SlackCatchupDeps;
  /** 176: memo chạy nền; lifecycle gọi `recover()` khi app lên và `stop()` khi tắt. */
  catchupMemos: MemoRuns;
  /** Có gì mới (125): đợt chưa xem của người gọi và đánh dấu đã xem (`/api/whats-new*`); `batchDir` = thư mục đợt đã đọc lúc lắp ráp. */
  whatsNew: WhatsNewApiDeps & { readonly batchDir: string };
  /** Tin nhắn cho member (223): tin của người gọi, và phần gửi của admin. */
  messages: MessagesApiDeps;
  /** Đếm lượt dùng (220): `POST /api/usage` và móc sau route ghi. Đọc ra cho trang Mức sử dụng (224): `overview`, `thresholds`. */
  usage: { readonly record: RecordUsage } & UsageApiDeps & UsageOverviewApiDeps;
  /** Ghi lỗi của app (221): móc quanh route, cổng để nơi khác tự báo, `stop` ghi nốt lúc tắt. */
  errors: ErrorApiDeps & { stop(): void };
  /** Trang Lỗi (225): đọc sổ lỗi ra, đặt cạnh sự cố hệ ngoài. */
  errorOverview: ErrorOverviewApiDeps;
  /** Trang Tốc độ (226): chỗ nghẽn, máy chủ, và ngưỡng. */
  speedOverview: SpeedOverviewApiDeps;
  /** Trang Dữ liệu (228): loại nào chiếm chỗ, tốc độ tăng, board không ai mở. */
  dataOverview: DataOverviewApiDeps;
  /** Trang Cần xử lý và số ở menu (227): `board`. `notify` báo việc nặng trên máy chạy app, chạy sau mỗi nhịp đo. */
  attention: AttentionApiDeps & { readonly notify: NotifySevere };
  /** Đo tốc độ và máy (222): móc quanh route; `start` bật nhịp đọc máy và ghi số đo (app fake: không làm gì), `stop` ghi nốt lúc tắt. */
  speed: Pick<SpeedWatch, "around"> & { start(): void; stop(): void };
  /** Port đọc credential (bản rõ, chỉ cho composition root dựng provider: 068/069/071/073). Không bao giờ ra HTTP. */
  aiCredentials: AiCredentialSource;
  /**
   * (073, D-5) Port giải credential AI theo người dùng (bản rõ): composition root cài port riêng của tool khác (095/101) bằng
   * `userIdOfViewer` + `resolveForUser` + provider `anthropic-api`. Không bao giờ ra HTTP; không có tham số chọn chủ key, luật key chung (114, ADR-0052) quyết định.
   */
  userAiCredentials: UserAiCredentialSource;
  /** Kernel bí mật của process (087, ADR-0043): một khoá chủ + một cipher; Kho bí mật AI (và 089) nhận đúng instance này. */
  secrets: SecretKernel;
  /** Trạm đẩy tín hiệu thay đổi (052): `GET /api/events`, nguồn tín hiệu đăng ký ở composition root. Lifecycle đóng mọi luồng khi tắt. */
  pushHub: PushHub;
  /** Số đo request `/api/*` (052, D-10). */
  requestRateMeter: RequestRateMeter;
  /** Chế độ mạng hiện tại (032): middleware `Host` và `GET /api/admin/invites` đọc mỗi lần; nhánh thật là hằng từ cấu hình, fake do harness đặt. */
  networkMode: () => NetworkMode;
  /** Hai địa chỉ app từ một nguồn (032, D-5): `local()` cho toast, `share()` cho link mời. */
  addresses: AppAddresses;
  /** Thông tin bản dựng hiện ở `GET /api/health` (029, D-11); fake đọc từ holder của harness mỗi lần. */
  buildInfo: () => BuildInfo;
  /** (071, D-2) Bộ chọn engine của job dịch: worker hỏi mỗi lần chạy job. */
  translationEngines: TranslationEngineSelector;
  /** Adapter GitHub gốc; mọi use case nhận bản có đo thời gian (`measuredGitHub`, 222) gọi xuống đúng adapter này. */
  github: GitHubGateway;
  notifier: Notifier;
  clock: Clock;
  settings: SettingStore;
  /** Handle SQLite dùng chung; đóng khi tắt app. */
  storage: Database;
  /** Kiểm môi trường (009): `POST /api/status/checks` gọi `run()`; nhánh thật còn kiểm một lần khi khởi động (`lifecycle`). */
  environmentChecks: EnvironmentChecks;
  /** Chỉ có ở nhánh thật: người gọi (main.ts) `start()` sau khi server lên và `stop()` khi tắt. */
  scheduler?: { start(): void; stop(): void };
  /** Bản sao định kỳ của `app.db` (156): chỉ nhánh thật, lifecycle gọi start/stop. */
  periodicBackup?: PeriodicBackup;
  /** Dọn nội dung issue đã đóng mỗi ngày (230): chỉ nhánh thật, lifecycle gọi start/stop. Fake chạy từng lượt qua harness. */
  contentCleanupLoop?: ContentCleanupLoop;
  /** Tự log worklog tới giờ hẹn (206): chỉ nhánh thật, lifecycle gọi start/stop. Fake chạy từng vòng qua harness. */
  worklogAutoLog?: AutoLogLoop;
  /** Chỉ có ở nhánh thật (006c): người gọi `recover()` → `start()` sau khi server lên, `stop()` khi tắt. Fake giữ worker trong `harness`. */
  translationWorker?: TranslationWorker;
  /** Chỉ có ở nhánh thật (007): người gọi `start()` sau worker, `stop()` (chờ) trước khi đóng DB. Fake giữ trong `harness`. */
  toastDispatcher?: ToastDispatcher;
  /** Chỉ có ở nhánh thật (013b: luôn dựng, kể cả khi chưa có project; `PollScheduler` nằm im thay vì không dựng); test chạy trực tiếp một chu kỳ mà không chờ hẹn giờ. */
  pollCycle?: PollRecorder;
  /** Chỉ có khi chạy fake — để mount test-harness routes. */
  harness?: {
    storage: Database;
    github: FakeGitHub;
    notifier: RecordingNotifier;
    clock: ControllableClock;
    pollCycle: PollRecorder;
    /** Một lượt dọn nội dung (230): `POST /__test__/issue-cleanup`; app fake không tự dọn. */
    contentCleanup: CleanIssueContents;
    /** Kiểm Claude CLI giả (009): đặt kết quả qua `POST /__test__/claude-cli/probe`. */
    claudeCliProbe: ScriptedClaudeCliProbe;
    /** Project đang theo dõi + đồng bộ như khi khởi động (013a); `reset()` về `[FAKE_POLL_PROJECT]`. */
    projects: HarnessProjects;
    environmentChecks: EnvironmentChecks;
    /** Worker hàng đợi dịch (006): không tự chạy, test gọi `drain()`. */
    translationWorker: TranslationWorker;
    scriptedTranslator: ScriptedTranslator;
    /** Sổ lần gọi engine theo provider (071, D-9): `GET /__test__/translator/engine-calls`; `/reset` xoá. */
    engineCalls: EngineCallLog;
    /** Bộ gửi toast (007): không tự chạy, test gọi `drain()`. */
    toastDispatcher: ToastDispatcher;
    /** Trạng thái sao lưu giả (156): `POST /__test__/backup-status`; `reset` về không lỗi. */
    backupStatus: HarnessBackupStatus;
    /** BuildInfo giả (020a): đặt qua `POST /__test__/build-info`; `reset` về `dev`. */
    buildInfo: HarnessBuildInfo;
    /** Admin mặc định, tài khoản, phiên, địa chỉ client giả (029, D-14). */
    identity: IdentityHarness;
    /** Luồng đẩy (052, D-9): `/__test__/push/*`, cờ từ chối, tự phát của route harness. */
    push: PushHarness;
    /** Khoá chủ giả (067) và gateway LiteLLM giả (068) của Kho bí mật AI. */
    aiSecrets: AiSecretsHarness;
    /** Chế độ mạng giả (032, D-7): đổi allowlist + địa chỉ chia sẻ, không đổi bind. */
    network: HarnessNetwork;
    /** Slack giả (174f): `/__test__/slack-catchup/slack*`; `/reset` về workspace giả ban đầu. */
    slackCatchup: SlackCatchupHarnessDeps;
    /** Cổng Jira giả của Worklog Assistant (088): `/__test__/worklog-assistant/jira`; (092) công tắc tự đếm + bản đếm ngày thiếu: `/__test__/worklog-assistant/reminder`. */
    worklogAssistant: { jira: FakeJiraGateway; reminder: ReminderAutoRefreshSwitch; shortDays: ShortDayTracker; ai: WorklogAiScript; logBatchGate: LogBatchGate; jiraReads: JiraReadCache; autoLog: RunAutoLog; editExamples: EditExampleSeedDeps };
    /** Thư mục đợt "Có gì mới" giả (125, D-8): `POST /__test__/whats-new/batches` thay file rồi nạp lại catalog; `/reset` về rỗng. */
    whatsNew: WhatsNewHarness;
    /** Đọc và dựng số đếm lượt dùng (220, 224): `GET`, `POST /__test__/usage`; `/reset` như app vừa chạy lại. */
    usage: UsageHarness;
    /** Đọc sổ lỗi (221): `GET /__test__/errors`; `/reset` như app vừa chạy lại. */
    errors: ErrorsHarness;
    /** Đọc và dựng số đo tốc độ (222, 226): `GET`, `POST /__test__/speed`; `/reset` như app vừa chạy lại. */
    speed: SpeedHarness;
    /** Thông báo việc nặng (227): `POST /__test__/attention/check`. */
    attention: AttentionHarness;
  };
}


/**
 * Trạm đẩy (052): tạo sớm (worker, bus, vòng poll cần `ChangeSignals`) và khai báo chủ đề + người nhận (D-2) của translator,
 * `admin` và nền tảng. Kernel không biết tên chủ đề của tool; chỉ chỗ này biết.
 */
export function createPushHub(options: PushHubOptions = {}): PushHub {
  const hub = new PushHub(options);
  hub.registerTopics([
    { topic: TRANSLATOR_TOPICS.issues, audience: { kind: "tool", tool: "translator" } },
    { topic: TRANSLATOR_TOPICS.projects, audience: { kind: "tool", tool: "translator" } },
    // 103 (D-5): chuông theo người: tín hiệu có đích tới đúng người đó (có translator), không đích (bản dịch mới) chỉ admin (052 AC-5).
    { topic: TRANSLATOR_TOPICS.unread, audience: { kind: "toolTarget", tool: "translator" } },
    { topic: TRANSLATOR_TOPICS.queue, audience: { kind: "admin" } },
    { topic: TRANSLATOR_TOPICS.status, audience: { kind: "admin" } },
    { topic: "admin.members", audience: { kind: "admin" } },
    { topic: "admin.invites", audience: { kind: "admin" } },
    { topic: "admin.aiSettings", audience: { kind: "admin" } },
    { topic: SESSION_TOPIC, audience: { kind: "target" } },
    // 223: tin nhắn: chỉ người nhận tin mới, hoặc các tab của chính người vừa đọc.
    { topic: MESSAGES_TOPIC, audience: { kind: "target" } },
    // 092 (D-7): nhắc log work (badge, banner, giờ nhắc); bản đếm ngày thiếu phát có đích theo người, route `self` của tool tự phát.
    { topic: WORKLOG_REMINDER_TOPIC, audience: { kind: "tool", tool: "worklog-assistant" } },
    // 145: bảng việc riêng: route `self` phát có đích tới đúng người ghi.
    { topic: TODO_BOARD_TOPIC, audience: { kind: "toolTarget", tool: TODO_TOOL } },
    // 176: tiến độ và kết quả memo, chỉ tới người tạo memo.
    { topic: CATCHUP_MEMO_TOPIC, audience: { kind: "toolTarget", tool: "slack-catchup" } },
  ]);
  return hub;
}

/** Nguồn tín hiệu "domain event" (D-3). Handler chỉ ghi nhận trong bộ nhớ; trạm phát ở tick sau (ADR-0011). */
export function wireTranslatorSignals(bus: Pick<InProcessEventBus, "subscribe">, signals: ChangeSignals): void {
  for (const type of ["IssueDiscovered", "ContentChanged", "IssueTranslationCancelled"] as const) {
    bus.subscribe(type, () => signals.signal(SIGNAL_ISSUE_AND_QUEUE));
  }
  bus.subscribe("TranslationReady", () => signals.signal(SIGNAL_TRANSLATION_READY));
  // 230: tab đang mở issue vừa bị dọn phải thấy là đã dọn; job hỏng của nó cũng vừa bị bỏ.
  bus.subscribe("IssueContentsCleaned", () => signals.signal([...SIGNAL_ISSUE_AND_QUEUE, TRANSLATOR_TOPICS.status]));
  // 105 (D-8): tập assignee đổi (kể cả chỉ bỏ assign) → `translator.issues` không đích: web tải lại chuông, Inbox của mọi người có translator.
  bus.subscribe("IssueAssigneesChanged", () => signals.signal([TRANSLATOR_TOPICS.issues]));
}

/** Hoàn tất lắp trạm đẩy khi Identity đã có (kiểm lại kết nối dùng `ResolveSession`) + đồng hồ đếm request. */
function buildPush(hub: PushHub, identity: IdentityApiDeps): { pushHub: PushHub; requestRateMeter: RequestRateMeter } {
  hub.bindResolver(createPushResolver(identity));
  return { pushHub: hub, requestRateMeter: new RequestRateMeter(() => performance.now()) };
}

interface IdentityWiring {
  storage: Database;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  hasher: PasswordHasher;
  serverLogin: ServerGitHubLogin;
  /** Tra người dùng GitHub theo login (104): bọc `GitHubGateway.findUser` của translator theo cấu trúc. */
  githubUsers: GitHubUserDirectory;
  port: number;
  log: (line: string) => void;
  clientAddress?: (c: Context) => string;
  /** Project đang theo dõi của translator, cho bộ chọn project của link mời (058; truyền theo cấu trúc, Identity không import tool). */
  trackedProjects: TrackedProjectSource;
  /** Địa chỉ gốc của link mời (058, D-2): `AppAddresses.share()` (032). */
  inviteBaseUrl: () => string;
  /** Chế độ mạng hiện tại (032, D-8): `GET /api/admin/invites` trả kèm. */
  networkMode: () => NetworkMode;
}

/** Các phần Identity dựng chung hai nhánh; nhánh fake giữ lại để harness dựng admin mặc định, phiên, và xoá đếm sai. */
export interface WiredIdentity {
  api: IdentityApiDeps;
  invites: InviteApiDeps;
  inviteSignup: InviteSignupApiDeps;
  members: MemberApiDeps;
  accounts: UserAccountRepository;
  /** (224) Ai được cấp tool từ khi nào, cho danh bạ của Số đo vận hành. */
  toolGrantDates: ToolGrantDates;
  sessions: SessionRepository;
  tokens: SessionTokens;
  hasher: PasswordHasher;
  throttle: LoginThrottle;
  /** Giới hạn tạo tài khoản qua link mời (059): harness xoá đếm ở `/reset`. */
  signupThrottle: SignupThrottle;
  /** Đặt quyền truy cập tool/project (030): harness dùng; 059 và 033 sẽ dùng ở nhánh thật. */
  setUserAccess: SetUserAccess;
  /** (118) Cấp board cho người vừa thêm nó: handler `ProjectAdded` lắp bằng `wireProjectAddedGrant`. */
  grantProjectToAdder: GrantProjectToAdder;
  /** (120a) Thu hồi board đã gỡ: handler `ProjectRemoved` lắp bằng `wireProjectRemovedRevoke`. */
  revokeRemovedProject: RevokeRemovedProject;
  /** (120a, D-6) Người xem của board (quyền member, link mời active, tên đăng nhập): adapter `translatorProjectAudienceOf`. */
  projectAudience: ReadProjectAudience;
}

/** Identity & Access (029): use case + repository SQLite, giới hạn đăng nhập sai trong bộ nhớ dùng `Clock`. */
function wireIdentity(w: IdentityWiring): WiredIdentity {
  const accounts = new SqliteUserAccountRepository(w.storage);
  const sessions = new SqliteSessionRepository(w.storage);
  const tokens = new CryptoSessionTokens();
  const throttle = new LoginThrottle(w.clock);
  const signupThrottle = new SignupThrottle(w.clock);
  const userAccess = new SqliteUserAccessRepository(w.storage);
  const base = { accounts, sessions, hasher: w.hasher, tokens, unitOfWork: w.unitOfWork, clock: w.clock };
  // 104 (ADR-0049): GitHub login của tài khoản, tra lười qua `GitHubUserDirectory`, kết quả lưu ở `github_login_check`.
  const githubLoginDeps = { accounts, checks: new SqliteGitHubLoginCheckRepository(w.storage), directory: w.githubUsers, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log };
  const githubLookups = new GitHubLoginLookups(githubLoginDeps);
  const api: IdentityApiDeps = {
    authState: new AuthState(accounts),
    setUp: new SetUpFirstAdmin({ ...base, events: w.bus }),
    logIn: new LogIn({ ...base, throttle }),
    logOut: new LogOut(sessions),
    changePassword: new ChangePassword({ ...base, throttle }),
    resolveSession: new ResolveSession({ sessions, accounts, tokens, clock: w.clock }),
    readAccess: new ReadUserAccess({ access: userAccess, catalog: GRANTABLE_TOOLS }),
    serverLogin: w.serverLogin,
    getGitHubLogin: new GetGitHubLogin(githubLookups),
    setGitHubLogin: new SetGitHubLogin(githubLoginDeps, githubLookups),
    cookieName: sessionCookieName(w.port),
    clientAddress: w.clientAddress ?? clientAddressOf,
    log: w.log,
  };
  const setUserAccess = new SetUserAccess({ accounts, access: userAccess, unitOfWork: w.unitOfWork, clock: w.clock, catalog: GRANTABLE_TOOLS });
  const inviteDeps = {
    invites: new SqliteInviteRepository(w.storage),
    accounts,
    tokens: new CryptoInviteTokens(),
    projects: createGrantableProjectCatalog({ translator: w.trackedProjects }),
    unitOfWork: w.unitOfWork,
    clock: w.clock,
    catalog: GRANTABLE_TOOLS,
  };
  const invites: InviteApiDeps = {
    createInvite: new CreateInvite(inviteDeps),
    stopInvite: new StopInvite(inviteDeps),
    listInvites: new ListInvites(inviteDeps),
    listGrantableTools: new ListGrantableTools(inviteDeps),
    inviteBaseUrl: w.inviteBaseUrl,
    networkMode: () => w.networkMode().kind,
    log: w.log,
  };
  const inviteSignup: InviteSignupApiDeps = {
    signUp: new SignUpWithInvite({ invites: inviteDeps.invites, accounts, access: userAccess, sessions, hasher: w.hasher, tokens, unitOfWork: w.unitOfWork, events: w.bus, clock: w.clock, catalog: GRANTABLE_TOOLS }),
    preview: new GetInvitePreview({ invites: inviteDeps.invites, projects: inviteDeps.projects, clock: w.clock, catalog: GRANTABLE_TOOLS }),
    throttle: signupThrottle,
    readAccess: api.readAccess,
    cookieName: api.cookieName,
    clientAddress: api.clientAddress,
    log: w.log,
  };
  const members: MemberApiDeps = {
    listMembers: new ListMembers({ accounts, sessions, invites: inviteDeps.invites, access: userAccess, projects: inviteDeps.projects, unitOfWork: w.unitOfWork, clock: w.clock }),
    setMemberAccess: new SetMemberAccess({ accounts, access: userAccess, unitOfWork: w.unitOfWork, clock: w.clock, catalog: GRANTABLE_TOOLS }),
    lockAccount: new LockAccount(base),
    unlockAccount: new UnlockAccount(base),
    resetMemberPassword: new ResetMemberPassword({
      accounts,
      // Mật khẩu tạm thật ở cả hai nhánh (033, D-5): không phải hệ ngoài; e2e đọc mật khẩu từ UI. Harness 060 giữ `FixedTemporaryPasswords` riêng.
      resetPassword: new ResetPassword({ ...base, temporaryPasswords: new CryptoTemporaryPasswords() }),
    }),
    changeUsername: new ChangeUsername({ accounts, unitOfWork: w.unitOfWork }),
    changeRole: new ChangeRole({ accounts, access: userAccess, unitOfWork: w.unitOfWork, clock: w.clock }),
    grantToolToMembers: new GrantToolToMembers({ accounts, access: userAccess, projects: inviteDeps.projects, unitOfWork: w.unitOfWork, clock: w.clock, catalog: GRANTABLE_TOOLS }),
    log: w.log,
  };
  const grantProjectToAdder = new GrantProjectToAdder({ accounts, access: userAccess });
  const revokeRemovedProject = new RevokeRemovedProject({ access: userAccess, invites: inviteDeps.invites });
  const projectAudience = new ReadProjectAudience({ accounts, access: userAccess, invites: inviteDeps.invites, clock: w.clock });
  return { api, invites, inviteSignup, members, accounts, toolGrantDates: userAccess, sessions, tokens, hasher: w.hasher, throttle, signupThrottle, setUserAccess, grantProjectToAdder, revokeRemovedProject, projectAudience };
}

/**
 * (118, ADR-0055 QĐ 4) Tracking → Identity qua composition root: project vừa thêm từ UI được cấp cho người thêm (member có translator),
 * trong transaction của `AddProject` (handler chỉ ghi DB; ném → rollback cả việc thêm). Identity không import tool, Tracking không import
 * Identity. Không log riêng (dòng `[projects] ADD … by=` đã có).
 */
export function wireProjectAddedGrant(bus: Pick<InProcessEventBus, "subscribe">, grant: Pick<GrantProjectToAdder, "handle">): void {
  bus.subscribe("ProjectAdded", (event) => grant.handle({ userId: event.addedBy, tool: "translator", projectId: event.projectId }));
}

/**
 * (119, ADR-0057 QĐ 3) Tracking → Identity qua composition root: member tự cấp board không hạn chế → board được cấp cho chính người đó,
 * trong transaction của `SelfGrantProject` (dùng lại `GrantProjectToAdder`; handler chỉ ghi DB; ném → rollback cả lịch sử tự cấp).
 * Không log riêng (dòng `[projects] SELF_GRANT … by=` đã có).
 */
export function wireProjectSelfGrantedGrant(bus: Pick<InProcessEventBus, "subscribe">, grant: Pick<GrantProjectToAdder, "handle">): void {
  bus.subscribe("ProjectSelfGranted", (event) => grant.handle({ userId: event.userId, tool: "translator", projectId: event.projectId }));
}

/**
 * (120a, ADR-0056 QĐ 2) Tracking → Identity qua composition root: board vừa gỡ bị thu hồi (xoá mọi hàng quyền board, bỏ board khỏi
 * quyền mẫu link mời), trong transaction của `RemoveProject` (handler chỉ ghi DB; ném → rollback cả việc gỡ). `onRevoked` nhận số
 * đếm cho dòng log `[projects] REMOVE` (đồng bộ, cùng lời gọi). Identity không import tool, Tracking không import Identity.
 */
export function wireProjectRemovedRevoke(
  bus: Pick<InProcessEventBus, "subscribe">,
  revoke: Pick<RevokeRemovedProject, "handle">,
  onRevoked: (counts: RevokedCounts) => void = () => {},
): void {
  bus.subscribe("ProjectRemoved", (event) => onRevoked(revoke.handle({ tool: "translator", projectId: event.projectId })));
}

/** (120a, D-6) Port `ProjectAudience` của Tracking trên Identity (tool `translator`); thật và fake dùng chung. */
export function translatorProjectAudienceOf(read: Pick<ReadProjectAudience, "audienceOf" | "usernamesOf">): ProjectAudience {
  return { audienceOf: (projectIds) => read.audienceOf("translator", projectIds), usernamesOf: (userIds) => read.usernamesOf(userIds) };
}

/**
 * (120a) Gỡ board, xem trước, mốc đã xem màn project: lắp chung hai nhánh (handler Identity + số đếm cho log ở đây, để không nhánh
 * nào quên dòng lắp). Translation và Notification đã đăng ký handler `ProjectRemoved` của chúng (cùng bus). Nhánh fake truyền log rỗng.
 * Không `wake()` poller sau khi gỡ.
 */
function wireProjectRemoval(w: {
  tracking: TrackingRepository;
  storage: Database;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  identity: Pick<WiredIdentity, "revokeRemovedProject" | "projectAudience">;
  log: (line: string) => void;
}): Pick<TranslatorApiDeps, "removeProject" | "previewProjectRemoval" | "advanceProjectsSeen"> & { audience: ProjectAudience; seen: ProjectActivitySeen } {
  const audience = translatorProjectAudienceOf(w.identity.projectAudience);
  const seen = new SqliteProjectActivitySeen(w.storage);
  const NONE: RevokedCounts = { grants: 0, invites: 0 };
  let revoked = NONE;
  wireProjectRemovedRevoke(w.bus, w.identity.revokeRemovedProject, (counts) => {
    revoked = counts;
  });
  const remove = new RemoveProject({ repository: w.tracking, audience, unitOfWork: w.unitOfWork, publisher: w.bus, clock: w.clock });
  const preview = new PreviewProjectRemoval({ repository: w.tracking, audience });
  const advance = new AdvanceProjectActivitySeen({ seen, clock: w.clock });
  return {
    audience,
    seen,
    removeProject: (seq, remover) => {
      revoked = NONE;
      const result = remove.run(seq, remover); // đã commit (ném → rollback, không log)
      w.log(formatRemoveLine(result, remover.userId, result.kind === "removed" ? revoked : NONE));
      return result;
    },
    previewProjectRemoval: (seq, viewer) => preview.run(seq, viewer),
    advanceProjectsSeen: (viewer, upTo) => advance.run(viewer, upTo),
  };
}

/**
 * (120b) Kiểm và sửa quy tắc đóng: lắp chung hai nhánh (dòng log + đánh thức poll ở đây, để không nhánh nào quên dòng lắp). Người xem
 * đọc qua cùng adapter `ProjectAudience` của gỡ board (120a). `wake` chạy sau commit, chỉ khi quy tắc thật sự đổi (nhánh thật:
 * `scheduler.wake()`; fake không có scheduler, e2e gọi `harness.runPoll()`). Nhánh fake truyền log và wake rỗng.
 */
function wireCloseRule(w: {
  tracking: TrackingRepository;
  github: GitHubGateway;
  unitOfWork: UnitOfWork;
  audience: ProjectAudience;
  log: (line: string) => void;
  wake: () => void;
}): Pick<TranslatorApiDeps, "inspectCloseRule" | "changeCloseRule"> {
  const inspect = new InspectCloseRule({ repository: w.tracking, github: w.github, audience: w.audience });
  const change = new ChangeCloseRule({ repository: w.tracking, audience: w.audience, unitOfWork: w.unitOfWork });
  return {
    inspectCloseRule: async (seq, viewer) => {
      let result: Awaited<ReturnType<TranslatorApiDeps["inspectCloseRule"]>>;
      try {
        result = await inspect.run(seq, viewer);
      } catch (e) {
        w.log(`[projects] CLOSE_RULE INSPECT FAIL reason=internal by=${viewer.userId}`);
        throw e;
      }
      w.log(formatCloseRuleInspectLine(result, viewer.userId));
      return result;
    },
    changeCloseRule: (seq, input, editor) => {
      let result: ReturnType<TranslatorApiDeps["changeCloseRule"]>;
      try {
        result = change.run(seq, input, editor); // đã commit
      } catch (e) {
        w.log(`[projects] CLOSE_RULE FAIL reason=internal by=${editor.userId}`);
        throw e;
      }
      w.log(formatCloseRuleLine(result, editor.userId));
      if (result.kind === "changed" && result.changed) w.wake();
      return result;
    },
  };
}

/**
 * (119) Tự cấp board và đặt cờ "board hạn chế": lắp chung hai nhánh (handler Identity + dòng log ở đây, để không nhánh nào quên dòng lắp).
 * Không đánh thức poller (board đã được quét). Nhánh fake truyền log rỗng.
 */
function wireSelfGrant(w: {
  tracking: TrackingRepository;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  ghHost: string;
  owners: MemberProjectOwners;
  identity: Pick<WiredIdentity, "grantProjectToAdder">;
  log: (line: string) => void;
}): Pick<TranslatorApiDeps, "selfGrantProject" | "setProjectRestricted"> {
  wireProjectSelfGrantedGrant(w.bus, w.identity.grantProjectToAdder);
  const selfGrant = new SelfGrantProject({ repository: w.tracking, unitOfWork: w.unitOfWork, ghHost: w.ghHost, owners: w.owners, publisher: w.bus, clock: w.clock });
  const setRestricted = new SetProjectRestricted({ repository: w.tracking, unitOfWork: w.unitOfWork });
  return {
    selfGrantProject: (url, requester) => {
      let result: SelfGrantProjectResult;
      try {
        result = selfGrant.run(url, requester); // đã commit
      } catch (e) {
        w.log(`[projects] SELF_GRANT FAIL reason=internal by=${requester.userId}`);
        throw e;
      }
      w.log(formatSelfGrantLine(result, requester.userId));
      return result;
    },
    setProjectRestricted: (seq, restricted, by) => {
      const result = setRestricted.run(seq, restricted); // đã commit (ném → rollback, không log)
      w.log(formatRestrictedLine(result, by));
      return result;
    },
  };
}

/** (018) Tạm dừng quét và quét lại một board: lắp chung hai nhánh, gồm việc Translation giữ và thả job. `onResumed` chạy sau commit. */
function wireBoardScan(w: {
  tracking: TrackingRepository;
  jobs: TranslationJobRepository;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  onResumed: () => void;
  log: (line: string) => void;
}): TranslatorApiDeps["setBoardScan"] {
  const jobs = new HoldJobsOnBoardScan(w.jobs);
  w.bus.subscribe("BoardScanPaused", jobs.paused);
  w.bus.subscribe("PausedIssuesReleased", jobs.released);
  const setScan = new SetBoardScan({ repository: w.tracking, unitOfWork: w.unitOfWork, publisher: w.bus, clock: w.clock });
  return (seq, paused, by) => {
    const result = setScan.run(seq, paused, by); // đã commit (ném → rollback, không log)
    w.log(formatBoardScanLine(result, by));
    if (result.kind === "ok" && result.changed && !paused) w.onResumed();
    return result;
  };
}

/**
 * (230, 231, ADR-0089) Dọn nội dung issue đã đóng và bản dịch cũ trong bộ đệm: lắp chung hai nhánh, gồm việc Translation xoá bản dịch theo. `onEnabled` chạy sau commit, khi admin vừa bật
 * hay vừa chỉnh số ngày.
 */
function wireContentCleanup(w: {
  storage: Database;
  tracking: TrackingRepository;
  jobs: TranslationJobRepository;
  github: GitHubGateway;
  settings: SettingStore;
  accountNames: AccountNames;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  onEnabled: () => void;
  log: (line: string) => void;
}): { api: TranslatorApiDeps["contentCleanup"]; cleanup: CleanIssueContents; store: SettingContentCleanupStore } {
  w.bus.subscribe("IssueContentsCleaned", new DropTranslationsOnContentsCleaned(w.jobs).handle);
  const store = new SettingContentCleanupStore(w.settings);
  const translations: IssueTranslations = { busyIssues: (ids, since) => w.jobs.busyIssues(ids, since), bytesOf: (ids, except) => w.jobs.translationBytesOf(ids, except) };
  const cache: CachedTranslations = new SqliteTranslationCache(w.storage, w.clock);
  const finder = new FindCleanableIssues({ repository: w.tracking, translations, owners: githubLoginOwnersOf(w.storage) });
  const cleanup = new CleanIssueContents({ finder, store, repository: w.tracking, translations, cache, github: w.github, unitOfWork: w.unitOfWork, publisher: w.bus, clock: w.clock });
  const rule = new SetContentCleanup({ finder, cache, store, unitOfWork: w.unitOfWork, clock: w.clock });
  const query = new ContentCleanupQuery({ ...w, translations, finder, cache, store, isRunning: () => cleanup.isRunning() });
  return {
    store,
    cleanup,
    api: {
      query,
      set: (input, by) => {
        const result = input === null ? rule.disable() : rule.enable(input.afterDays, input.previewId, by); // đã commit
        const line = formatCleanupRuleLine(result, by);
        if (line !== null) w.log(line);
        if (result.kind === "ok" && result.changed && result.rule !== null) w.onEnabled();
        return result;
      },
    },
  };
}

/** (118) Deps của danh sách owner cho phép member tự thêm board: đọc (mọi người có translator) và đặt (admin, có log). */
function memberProjectOwnersDeps(owners: MemberProjectOwners, log: (line: string) => void): TranslatorApiDeps["memberProjectOwners"] {
  const set = new SetMemberProjectOwners({ owners, log });
  return { list: () => owners.list(), set: (input) => set.run(input) };
}

/**
 * Kernel bí mật của process (087, ADR-0043, D-3): MỘT `MasterKeyStore` và MỘT `SecretCipher` mỗi nhánh, đưa cùng instance cho
 * mọi người dùng (Kho bí mật AI nay, worklog 089 sau): mất khoá chủ áp mọi loại bí mật. `ai-check`/`translate-parity` dựng riêng bản chỉ đọc.
 */
export interface SecretKernel {
  readonly masterKeys: MasterKeyStore;
  readonly cipher: SecretCipher;
}

function secretKernelOf(masterKeys: MasterKeyStore): SecretKernel {
  return { masterKeys, cipher: new AesGcmSecretCipher(masterKeys) };
}

function wireTodo(w: { storage: Database; unitOfWork: UnitOfWork; clock: Clock; log: (line: string) => void }): TodoApiDeps {
  const deps = { repository: new SqliteTaskBoardRepository(w.storage), todayRepository: new SqliteTodayRepository(w.storage), signalRepository: new SqliteSignalRepository(w.storage), unitOfWork: w.unitOfWork, clock: w.clock };
  return {
    getBoard: new GetBoard(deps),
    countOpenToday: new CountOpenToday(deps),
    addSticky: new AddSticky(deps),
    addTask: new AddTask(deps),
    setTaskDone: new SetTaskDone(deps),
    renameTask: new RenameTask(deps),
    editSticky: new EditSticky(deps),
    setTaskDeleted: new SetTaskDeleted(deps),
    setStickyDeleted: new SetStickyDeleted(deps),
    placeTask: new PlaceTask(deps),
    placeSticky: new PlaceSticky(deps),
    chooseForToday: new ChooseForToday(deps),
    placeTodayItem: new PlaceTodayItem(deps),
    openChildSticky: new OpenChildSticky(deps),
    moveSticky: new MoveSticky(deps),
    setBoardLayout: new SetBoardLayout(deps),
    setImportant: new SetImportant(deps),
    setDue: new SetDue(deps),
    setDoing: new SetDoing(deps),
    log: w.log,
    classifyStorageError: classifyStorageFailure,
  };
}

/** (173, ADR-0071) Gateway AI hiện tại cho Slack Catchup: chỉ dấu vân và dạng che mà trang Cài đặt AI đang hiện, không base URL. */
export function currentAiGatewayOf(settings: Pick<GetAiSettings, "read">): CurrentAiGateway {
  return {
    read: () => {
      const { baseUrl } = settings.read();
      return baseUrl.state === "set" ? { fingerprint: baseUrl.fingerprint, maskedBaseUrl: baseUrl.masked } : null;
    },
  };
}

type SlackCatchupDeps = SlackCatchupApiDeps & SlackConnectionApiDeps & CatchupChannelsApiDeps & CatchupMemosApiDeps;

/**
 * (176) AI tạo memo theo người dùng: key riêng, chưa có thì key chung của app (`resolveForUser`, ADR-0052). Kiểm trước và mỗi lần gọi đều so
 * dấu vân gateway admin đã xác nhận, đọc lại mỗi lần (ADR-0071). `build` chỉ khác nhau ở provider: thật (`buildRealCatchupAi`) hay giả.
 */
export function catchupMemoAiOf(w: { credentials: UserAiCredentialSource; settings: SettingStore; build: (wiring: Pick<CatchupAiWiring, "credential" | "confirmedGateway">) => CatchupAi }): MemoAiSource {
  const credentialOf = (userId: number) => (): CatchupCredential => w.credentials.resolveForUser(userId, SLACK_CATCHUP_AI_FEATURE);
  const confirmedGateway = (): string | null => readConfirmedGateway(w.settings);
  return {
    unavailableFor: (userId) => {
      const check = catchupAiPreflight(credentialOf(userId)(), confirmedGateway());
      return check.ok ? null : check.reason;
    },
    forUser: (userId) => w.build({ credential: credentialOf(userId), confirmedGateway }),
  };
}

/** AI tạo memo của app fake (176): cùng adapter khoá gateway với nhánh thật, provider giả trả lời theo chính nội dung nhận được; harness treo, làm lỗi và đếm qua `control` (176f). */
function buildFakeCatchupAi(w: Pick<CatchupAiWiring, "credential" | "confirmedGateway" | "calls">, control: FakeCatchupAiControl): CatchupAi {
  const answers = new FakeAiProvider({
    id: "catchup-ai-fake",
    acceptsCredential: true,
    script: (request) => ({ output: fakeCatchupAnswer(request.content), model: request.credential?.model ?? null, usage: { inputTokens: request.content.length, outputTokens: 100 } }),
  });
  const provider: AiProvider = {
    id: answers.id,
    call: async (request, options) => {
      const gate = await control.next(request.content, options?.signal);
      if (gate === "aborted") throw new AiCallFailure("aborted");
      if (gate !== "ok") throw new AiCallFailure(gate.fail.reason, undefined, "", false, gate.fail.retryAfterSec ?? null);
      return answers.call(request, options);
    },
  };
  return catchupAiOf({ ...w, provider });
}

/** (173–178) Hai nhánh chỉ khác cổng Slack và provider AI; token Slack niêm phong bằng cùng `SecretCipher` của process (ADR-0043). */
function wireSlackCatchup(w: {
  storage: Database;
  settings: SettingStore;
  unitOfWork: UnitOfWork;
  clock: Clock;
  aiSettings: Pick<GetAiSettings, "read">;
  slack: SlackGateway;
  cipher: SecretCipher;
  ai: MemoAiSource;
  signals: ChangeSignals;
  errors: ErrorReporter;
  /** (222) Lúc chờ theo lời Slack (`Retry-After`) cũng là chờ Slack. */
  calls: ExternalCalls;
  log: (line: string) => void;
}): SlackCatchupDeps {
  const workspaces = new SqliteAllowedWorkspaceRepository(w.storage);
  const connections = new SqliteSlackConnectionRepository(w.storage);
  const connectionDeps: SlackConnectionDeps = { connections, workspaces, settings: w.settings, slack: w.slack, cipher: w.cipher, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log };
  const credentials = new SlackCredentials(connectionDeps);
  const now = (): number => performance.now();
  const catchupChannels = new CatchupChannels({ credentials, workspaces, slack: w.slack, clock: w.clock, wait: (ms, signal) => waitedCall(w.calls, "slack", "slack-catchup", () => abortableWait(ms, signal)), now, log: w.log, errors: w.errors });
  const memoRuns = new MemoRuns({
    channels: catchupChannels, credentials, workspaces, slack: w.slack, ai: w.ai, memos: new SqliteMemoRepository(w.storage), unitOfWork: w.unitOfWork,
    clock: w.clock, wait: abortableWait, now, signals: w.signals, errors: w.errors, classifyStorageError: classifyStorageFailure, log: w.log,
  });
  return {
    sourceSettings: new SourceSettings({
      settings: w.settings,
      workspaces,
      connections,
      memoRuns,
      gateway: currentAiGatewayOf(w.aiSettings),
      unitOfWork: w.unitOfWork,
      clock: w.clock,
      log: w.log,
    }),
    slackConnections: new SlackConnections(connectionDeps, credentials),
    catchupChannels,
    memoRuns,
    log: w.log,
    classifyStorageError: classifyStorageFailure,
  };
}

/**
 * Worklog Assistant (088, 089, 090; 093 bộ rule của context Logging Rules): dùng chung hai nhánh; chỉ khác cổng Jira (`HttpJiraGateway` thật hay `FakeJiraGateway`) và kernel bí mật
 * (089: PAT niêm phong bằng cùng `SecretCipher` của process, D-3). Tên tài khoản app cho danh sách liên kết lấy qua `ListAccounts` của
 * Identity, nối ở đây (Worklog không import Identity, AC-23). (092) Bản đếm ngày thiếu: nhánh thật tự đếm luôn bật, nhánh fake theo công
 * tắc harness (mặc định tắt); trả kèm `shortDays` để harness xoá bản đếm khi `/reset`.
 */
function wireWorklogAssistant(w: {
  settings: SettingStore;
  jira: JiraGateway;
  log: (line: string) => void;
  storage: Database;
  unitOfWork: UnitOfWork;
  clock: Clock;
  cipher: SecretCipher;
  accounts: UserAccountRepository;
  sessions: SessionRepository;
  /** (100) Quyền tool của Identity: ai đủ điều kiện làm chủ bản share (`ShareOwnerDirectory`). */
  readAccess: Pick<ReadUserAccess, "of">;
  /** Trạm đẩy (052): tín hiệu `worklog-assistant.reminder` có đích theo người (092 D-7). */
  signals: ChangeSignals;
  /** Báo dòng log hỏng (221). Cổng `jira` truyền vào đã tự báo lỗi của Jira. */
  errors: ErrorReporter;
  /** Chỗ báo lỗi riêng cho từng ngày tự log (221). */
  errorsWithin: ErrorApiDeps["within"];
  /** Công tắc tự đếm ngày thiếu (092 D-3): thật luôn `true`; fake do harness. */
  autoRefresh: () => boolean;
  /** (202) Xem `SendChatMessageDeps.trustMissingDateQuote`: chỉ nhánh fake truyền `true`. */
  trustMissingDateQuote?: boolean;
  /** Fake: harness đếm lần làm mới đã xong (092 D-11). */
  onRefreshed?: () => void;
  /** (095) Gọi AI soạn nháp bằng key cá nhân: `draftAssistantAiOf` với provider thật hay `FakeAiProvider` theo kịch bản harness. */
  draftAi: DraftAssistantAi;
  /** (098) Gọi AI xem lại instruction bằng key cá nhân: `instructionReviewAiOf` với provider thật riêng hay cùng `FakeAiProvider` của 095. */
  instructionReviewAi: InstructionReviewAi;
}): {
  api: WorklogAssistantApiDeps;
  shortDays: ShortDayTracker;
  logBatchGate: LogBatchGate;
  jiraReads: JiraReadCache;
  /** (206) Một vòng tự log: nhánh thật chạy bằng `AutoLogLoop`, nhánh fake qua harness. */
  autoLog: RunAutoLog;
  /** (099) Cho harness gieo ví dụ sửa qua đúng kho và bộ đọc rule của app. */
  editExampleSeeding: Omit<EditExampleSeedDeps, "userIdOf" | "clock">;
} {
  const listAccounts = new ListAccounts({ accounts: w.accounts, sessions: w.sessions, clock: w.clock });
  const accountNames: AppAccountNames = {
    usernamesOf: (ids) => {
      const wanted = new Set(ids);
      return new Map(listAccounts.list().filter((a) => wanted.has(a.id)).map((a) => [a.id, a.username]));
    },
  };
  const deps: JiraConnectionDeps = {
    repository: new SqliteJiraConnectionRepository(w.storage),
    cipher: w.cipher,
    settings: w.settings,
    unitOfWork: w.unitOfWork,
    clock: w.clock,
    log: w.log,
  };
  const getJiraConnection = new GetJiraConnection(deps);
  const credentials = new JiraCredentials(deps);
  const listJiraLinks = new ListJiraLinks({ ...deps, accountNames });
  // 092 (D-4): mỗi lần đọc thành công (trang ngày, lịch, chính bản đếm) vá bản đếm ngày thiếu; tracker dựng sau nên nối qua biến.
  let shortDays: ShortDayTracker | undefined;
  // 205 (ADR-0077): kết quả đọc Jira gần nhất, chỉ cho phần nhìn trước tự log.
  const jiraReads = new JiraReadCache(w.clock);
  const readMyWorklogs = new ReadMyWorklogs({ credentials, gateway: w.jira, clock: w.clock, log: w.log, cache: jiraReads, onDayTotals: (credential, today, days) => shortDays?.record(credential, today, days) });
  // 091: ngày nghỉ theo người (bảng worklog_day_off), cùng một repository cho đọc lịch và đánh dấu.
  const dayOffs = new SqliteDayOffRepository(w.storage);
  // 092: bản đếm ngày thiếu theo người trong bộ nhớ tiến trình + giờ nhắc (bảng worklog_reminder_time).
  const tracker = new ShortDayTracker({
    credentials, readMyWorklogs, dayOffs, clock: w.clock, signals: w.signals, log: w.log, autoRefresh: w.autoRefresh,
    ...(w.onRefreshed ? { onRefreshed: w.onRefreshed } : {}),
  });
  shortDays = tracker;
  // App vừa ghi hoặc sửa worklog: cả bản đếm ngày thiếu lẫn worklog đã nhớ đều thành cũ.
  const afterJiraWrite = {
    invalidate: (userId: number): void => {
      tracker.invalidate(userId);
      jiraReads.forgetDays(userId);
    },
  };
  const reminderTimes = new SqliteReminderTimeRepository(w.storage);
  // 093 (context Logging Rules, ADR-0045): bộ rule theo người (bảng logging_rule_set + logging_rule_set_version); không gọi Jira.
  // 094: nhiều bộ mỗi người, bộ đang dùng, xoá mềm (migration 0024); cùng một repository cho mọi use case.
  const ruleSets = new SqliteRuleSetRepository(w.storage);
  // 100 (D-5): ai đủ điều kiện làm chủ bản share, tính lúc đọc từ Identity (Logging Rules không import Identity).
  const shareOwners = shareOwnerDirectoryOf({ listAccounts, readAccess: w.readAccess });
  // 095 (ADR-0045, ADR-0046): Worklog đọc bộ rule đang dùng qua port của mình; adapter bọc `ReadRuleSetSnapshot` của Logging Rules ở đây.
  const readRuleSetSnapshot = new ReadRuleSetSnapshot({ repository: ruleSets });
  const activeRuleSet = activeRuleSetReaderOf(readRuleSetSnapshot);
  // 099 (D-5, D-7): ví dụ sửa so ánh xạ theo đúng phiên bản / phiên bản mới nhất của bộ, cũng qua port của Worklog.
  const ruleSetVersions = ruleSetVersionReaderOf(readRuleSetSnapshot);
  const drafts = new SqliteDraftRepository(w.storage);
  const chats = new SqliteChatRepository(w.storage);
  // 096 (D-8): một cổng một lô mỗi người trong tiến trình, dùng chung cho lô log, lưu nháp và bước áp thao tác của chat.
  const logBatchGate = new LogBatchGate();
  const logged = new SqliteLoggedWorklogRepository(w.storage);
  // 099 (D-4): ví dụ sửa (bảng worklog_edit_example, migration 0028), ghi khi log, đọc khi soạn prompt và trên trang bộ rule.
  const editExamples = new SqliteEditExampleRepository(w.storage);
  const readTicketTitles = new ReadTicketTitles({ credentials, gateway: w.jira, log: w.log, cache: jiraReads });
  // 205, 206 (ADR-0077): lịch tự log theo người, các ngày đã tới giờ và kết quả (migration 0058, 0059, 0060). `autoLogClaims` nhận ngày tới giờ, cả khi
  // người dùng đổi lịch hay ngày nghỉ.
  const autoLogSchedules = new SqliteAutoLogScheduleRepository(w.storage);
  const autoLogDeps = { schedules: autoLogSchedules, dayOffs, credentials, unitOfWork: w.unitOfWork, clock: w.clock };
  const autoLogRuns = new SqliteAutoLogRunRepository(w.storage);
  const autoLogClaims = new AutoLogClaims({ schedules: autoLogSchedules, dayOffs, runs: autoLogRuns, clock: w.clock });
  const autoLogResults = new AutoLogResults({ runs: autoLogRuns, logged, unitOfWork: w.unitOfWork, clock: w.clock });
  const readAutoLogSchedule = new ReadAutoLogSchedule({ ...autoLogDeps, runs: autoLogRuns });
  // 206: đường ghi worklog duy nhất, chung cho log tay và tự log.
  const draftBatchWriter = new DraftBatchWriter({
    credentials, gateway: w.jira, drafts, logged, examples: editExamples, ruleVersions: ruleSetVersions, shortDays: afterJiraWrite, gate: logBatchGate, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log, errors: w.errors,
  });
  const sendChatMessage = new SendChatMessage({
    drafts, chats, rules: activeRuleSet, examples: editExamples, ruleVersions: ruleSetVersions, ai: w.draftAi, worklogs: readMyWorklogs, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log, errors: w.errors, batchGate: logBatchGate,
    ...(w.trustMissingDateQuote === undefined ? {} : { trustMissingDateQuote: w.trustMissingDateQuote }),
    // 101: câu hỏi trong chat đọc Jira qua ReadMyWorklogs.range, ngày nghỉ và bộ rule đang dùng của chính người hỏi.
    answerQuestion: new AnswerQuestion({ rules: activeRuleSet, worklogs: readMyWorklogs, dayOffs, clock: w.clock }),
  });
  const autoLog = new RunAutoLog({
    schedules: autoLogSchedules, runs: autoLogRuns, claims: autoLogClaims, dayOffs, credentials, gateway: w.jira, myWorklogs: readMyWorklogs, ticketTitles: readTicketTitles,
    // 206 AC-14: cùng điều kiện với chủ bản share (100): còn tài khoản, không bị khoá, còn quyền tool.
    accounts: { isActive: (userId) => shareOwners.eligibleOwners([userId]).has(userId) },
    drafts, rules: activeRuleSet, logged, gate: logBatchGate, chat: sendChatMessage, writer: draftBatchWriter, signals: w.signals, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log,
    errors: w.errors, within: w.errorsWithin,
  });
  // 206: link của dòng nháp chưa rõ, theo địa chỉ Jira đang lưu.
  const issueUrlOf = (key: string): string | null => {
    const jira = readCurrentJira(w.settings);
    return jira !== null && isJiraIssueKey(key) ? jiraBrowseUrlOf(jira.url, key) : null;
  };
  const api: WorklogAssistantApiDeps = {
    getJiraSetup: new GetJiraSetup({ settings: w.settings }),
    // 102 D-2: địa chỉ + Loại Jira ghi trong một UnitOfWork.
    setJiraBaseUrl: new SetJiraBaseUrl({ settings: w.settings, log: w.log, unitOfWork: w.unitOfWork }),
    checkJiraServer: new CheckJiraServer({ settings: w.settings, gateway: w.jira, log: w.log }),
    getJiraConnection,
    saveJiraToken: new SaveJiraToken({ ...deps, gateway: w.jira }),
    deleteJiraToken: new DeleteJiraToken(deps),
    checkJiraConnection: new CheckJiraConnection({ credentials, gateway: w.jira, connection: getJiraConnection, log: w.log }),
    listJiraLinks,
    removeJiraLink: new RemoveJiraLink({ ...deps, list: listJiraLinks }),
    readMyWorklogs,
    readWorklogCalendar: new ReadWorklogCalendar({ readMyWorklogs, dayOffs, credentials, clock: w.clock }),
    setDayOff: new SetDayOff({ dayOffs, claims: autoLogClaims, unitOfWork: w.unitOfWork, clock: w.clock }),
    readWorklogReminder: new ReadWorklogReminder({ clock: w.clock, times: reminderTimes, shortDays: tracker, autoLog: autoLogResults }),
    setReminderTimes: new SetReminderTimes({ clock: w.clock, times: reminderTimes }),
    getRuleSet: new GetRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork }),
    saveRuleSet: new SaveRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork, clock: w.clock }),
    listRuleSets: new ListRuleSets({ repository: ruleSets, unitOfWork: w.unitOfWork }),
    createRuleSet: new CreateRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork, clock: w.clock }),
    renameRuleSet: new RenameRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork }),
    activateRuleSet: new ActivateRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork }),
    deleteRuleSet: new DeleteRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork, clock: w.clock }),
    getRuleSetShare: new GetRuleSetShare({ repository: ruleSets, owners: shareOwners, unitOfWork: w.unitOfWork, clock: w.clock }),
    shareRuleSet: new ShareRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork, clock: w.clock }),
    unshareRuleSet: new UnshareRuleSet({ repository: ruleSets, unitOfWork: w.unitOfWork }),
    listSharedRuleSets: new ListSharedRuleSets({ repository: ruleSets, owners: shareOwners, unitOfWork: w.unitOfWork }),
    getSharedRuleSet: new GetSharedRuleSet({ repository: ruleSets, owners: shareOwners, unitOfWork: w.unitOfWork }),
    copySharedRuleSet: new CopySharedRuleSet({ repository: ruleSets, owners: shareOwners, unitOfWork: w.unitOfWork, clock: w.clock }),
    // 098: xem lại instruction bằng AI, không trạng thái (không đọc/ghi bộ rule); dòng log `[worklog-ai] REVIEW` chỉ mã/số.
    reviewInstruction: new ReviewInstruction({ ai: w.instructionReviewAi, log: w.log }),
    getDraftDay: new GetDraftDay({ drafts, unitOfWork: w.unitOfWork, clock: w.clock, issueUrlOf, batchGate: logBatchGate }),
    saveDraftDay: new SaveDraftDay({ drafts, rules: activeRuleSet, unitOfWork: w.unitOfWork, clock: w.clock, batchGate: logBatchGate, issueUrlOf }),
    moveDraftEntries: new MoveDraftEntries({ drafts, unitOfWork: w.unitOfWork, clock: w.clock, batchGate: logBatchGate }),
    holdDraftEntries: new HoldDraftEntries({ drafts, unitOfWork: w.unitOfWork, clock: w.clock, batchGate: logBatchGate }),
    confirmNotLogged: new ConfirmNotLogged({ drafts, unitOfWork: w.unitOfWork, clock: w.clock, batchGate: logBatchGate }),
    autoLogResults,
    // 207: hoàn tác một lần tự log, cùng cổng một lô với log tay và tự log.
    undoAutoLog: new UndoAutoLog({
      runs: autoLogRuns, logged, drafts, examples: editExamples, credentials, gateway: w.jira, gate: logBatchGate, shortDays: afterJiraWrite, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log,
    }),
    readAutoLogSchedule,
    setAutoLogSchedule: new SetAutoLogSchedule({ ...autoLogDeps, claims: autoLogClaims, view: readAutoLogSchedule, log: w.log }),
    dismissAutoLogHint: new DismissAutoLogHint(autoLogDeps),
    previewAutoLog: new PreviewAutoLog({ ...autoLogDeps, gate: logBatchGate, runs: autoLogRuns, drafts, rules: activeRuleSet, logged, myWorklogs: readMyWorklogs, ticketTitles: readTicketTitles, cache: jiraReads }),
    getChat: new GetChat({ chats, unitOfWork: w.unitOfWork, clock: w.clock, ai: w.draftAi, rules: activeRuleSet }),
    startNewChat: new StartNewChat({ chats, unitOfWork: w.unitOfWork, clock: w.clock }),
    sendChatMessage,
    // 097: xem trước đọc thêm worklog đã có qua ReadMyWorklogs.range và comment tool đã gửi để cảnh báo log trùng.
    previewLogBatch: new PreviewLogBatch({
      credentials, gateway: w.jira, myWorklogs: readMyWorklogs, logged, drafts, gate: logBatchGate, rules: activeRuleSet, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log,
    }),
    logDraftBatch: new LogDraftBatch({ credentials, gateway: w.jira, drafts, rules: activeRuleSet, gate: logBatchGate, writer: draftBatchWriter, unitOfWork: w.unitOfWork, clock: w.clock }),
    // 204: chuyển ngày một worklog đã log; bản ghi đã log (nếu do tool tạo) theo ngày mới.
    moveLoggedWorklog: new MoveLoggedWorklog({ credentials, gateway: w.jira, logged, shortDays: afterJiraWrite, clock: w.clock, log: w.log }),
    // 093b (D-1, D-4): kiểm ticket của một phiên bản bộ rule ở Worklog: phiên bản qua RuleSetVersionReader (Logging Rules không gọi Jira),
    // thông tin đăng nhập qua JiraCredentials, ticket qua cổng Jira đã chọn ở trên (thật hoặc FakeJiraGateway, Server hay Cloud theo JiraAuth).
    checkRuleTickets: new CheckRuleTickets({ ruleSets: ruleSetVersions, credentials, gateway: w.jira, unitOfWork: w.unitOfWork, log: w.log }),
    // 201: title ticket cho bảng nháp, cùng thông tin đăng nhập và cổng Jira như trên.
    readTicketTitles,
    listEditExamples: new ListEditExamples({ examples: editExamples, ruleVersions: ruleSetVersions, unitOfWork: w.unitOfWork }),
    deleteEditExample: new DeleteEditExample({ examples: editExamples, unitOfWork: w.unitOfWork }),
  };
  return { api, shortDays: tracker, logBatchGate, jiraReads, autoLog, editExampleSeeding: { rules: activeRuleSet, ruleVersions: ruleSetVersions, examples: editExamples, unitOfWork: w.unitOfWork } };
}

/** Bản chụp bộ rule của Logging Rules → hình dạng của Worklog (chỉ trường prompt và so ánh xạ cần; 095 D-7, 099 D-5). */
function draftRuleSetOf(s: RuleSetSnapshot): DraftRuleSet {
  return {
    ruleSetId: s.ruleSetId,
    version: s.version,
    instruction: s.instruction,
    rows: s.rows.map((r) => ({
      project: r.project,
      kind: r.kind,
      defaultLogTicket: r.defaultLogTicket,
      workTypeTickets: r.workTypeTickets.map((t) => ({ workType: t.workType, ticket: t.ticket })),
      signals: { jiraPrefixes: [...r.signals.jiraPrefixes], repos: [...r.signals.repos], keywords: [...r.signals.keywords] },
    })),
  };
}

/**
 * Adapter `ShareOwnerDirectory` (100 D-5): người còn tài khoản, không bị khoá, được vào route đọc của Worklog Assistant (cùng quyết định với
 * cổng route: admin luôn được, member cần quyền tool) → `username`. Đọc mỗi lần gọi: khoá, thu hồi quyền, đổi username có hiệu lực ngay.
 */
export function shareOwnerDirectoryOf(w: { listAccounts: Pick<ListAccounts, "list">; readAccess: Pick<ReadUserAccess, "of"> }): ShareOwnerDirectory {
  return {
    eligibleOwners: (userIds) => {
      const wanted = new Set(userIds);
      const eligible = w.listAccounts
        .list()
        .filter((a) => wanted.has(a.id) && a.lockedAt === null)
        .filter((a) => decideRouteAccess(w.readAccess.of({ userId: a.id, role: a.role }), { tool: WORKLOG_ASSISTANT_TOOL, access: "read" }) === "allow");
      return new Map(eligible.map((a) => [a.id, a.username]));
    },
  };
}

/** Adapter `ActiveRuleSetReader` (095 D-7): bản chụp phiên bản hiện hành của bộ đang dùng. */
function activeRuleSetReaderOf(read: ReadRuleSetSnapshot): ActiveRuleSetReader {
  return {
    current: (userId) => {
      const s = read.current(userId);
      return s === null ? null : draftRuleSetOf(s);
    },
  };
}

/** Adapter `RuleSetVersionReader` (099 D-5, D-7): đúng phiên bản / phiên bản mới nhất của một bộ của chính người dùng. */
function ruleSetVersionReaderOf(read: ReadRuleSetSnapshot): RuleSetVersionReader {
  return {
    of: (userId, ruleSetId, version) => {
      const r = read.of(userId, ruleSetId, version);
      return r.ok ? draftRuleSetOf(r.snapshot) : null;
    },
    latest: (userId, ruleSetId) => {
      const r = read.latest(userId, ruleSetId);
      return r.ok ? { found: true, ruleSet: r.snapshot === null ? null : draftRuleSetOf(r.snapshot) } : { found: false };
    },
  };
}

/** Hạn một lần gọi AI soạn nháp (095 D-7). */
export const DRAFT_AI_TIMEOUT_MS = 60_000;
/** Tuỳ chọn provider `anthropic-api` của AI soạn nháp (095 D-7): một instance cho cả process. */
export const DRAFT_AI_PROVIDER_OPTIONS: AnthropicApiProviderOptions = { defaultTimeoutMs: DRAFT_AI_TIMEOUT_MS, maxOutputTokens: 4096 };

/** Hạn một lần gọi AI xem lại instruction (098 D-4, Câu hỏi 4). */
export const INSTRUCTION_REVIEW_TIMEOUT_MS = 90_000;
/**
 * Tuỳ chọn provider `anthropic-api` của lần xem lại instruction (098 D-4, Câu hỏi 4): một instance riêng cho cả process, trần đầu ra lớn hơn
 * AI soạn nháp (bản viết lại tối đa 4000 ký tự + tối đa 20 vấn đề × 500 ký tự).
 */
export const INSTRUCTION_REVIEW_PROVIDER_OPTIONS: AnthropicApiProviderOptions = { defaultTimeoutMs: INSTRUCTION_REVIEW_TIMEOUT_MS, maxOutputTokens: 8192 };

interface UserAiWiring {
  readonly credentials: UserAiCredentialSource;
  readonly provider: AiProvider;
  /** Báo lần gọi hỏng (221) với lý do thật, trước khi lỗi của key chung bị gộp thành `failed`. */
  readonly errors?: ErrorReporter;
  /** Đo lần gọi (222). */
  readonly calls?: ExternalCalls;
}

type UserAiRequest = { readonly systemPrompt: string; readonly content: string; readonly outputSchema: object };
type UserAiCall =
  | { readonly ok: true; readonly output: unknown; readonly model: string | null; readonly keySource: AiKeySource }
  | { readonly ok: false; readonly reason: DraftAiFailureReason; readonly keySource?: AiKeySource };

/**
 * Một lần gọi AI có cấu trúc cho tính năng AI của người dùng (công thức 073, dùng chung 095 và 098; 114, ADR-0052: luật key chung;
 * 115: `feature` = mã tính năng trong danh mục key chung): `resolveForUser` → lý do key (kể cả `shared_key_off`; không `keySource`), hoặc một lần `provider.call` với credential của key đã chọn (key riêng, hoặc key
 * chung của app), hạn `timeoutMs`, signal của request. `AiCallFailure` → lý do (`process_failed`, `credential_unsupported` → `failed`);
 * lỗi khác → `failed`. (114 D-4) Lần gọi bằng key app thất bại `key_rejected` | `access_denied` | `rate_limited` → `failed` (báo admin,
 * không dẫn người dùng tới trang Key AI). Kết quả mang `keySource` khi đã tới provider. Không cache, không retry, không đổi key giữa
 * lượt, không log: token chỉ đi vào provider.
 */
async function callWithUserAiKey(
  w: UserAiWiring,
  feature: SharedKeyFeatureId,
  userId: number,
  request: UserAiRequest,
  timeoutMs: number,
  signal: AbortSignal | undefined,
): Promise<UserAiCall> {
  const r = w.credentials.resolveForUser(userId, feature);
  if (!r.ok) return { ok: false, reason: r.reason };
  const { keySource } = r;
  const { token, baseUrl, model, authHeader } = r.credential;
  try {
    const result = await measuredAiCall(w.calls, "worklog-assistant", keySource, () =>
      w.provider.call(
        { systemPrompt: request.systemPrompt, content: request.content, outputSchema: request.outputSchema, timeoutMs, credential: { token, baseUrl, model, authHeader } },
        signal ? { signal } : {},
      ),
    );
    return { ok: true, output: result.output, model: result.model, keySource };
  } catch (error) {
    const reason = draftAiReasonOf(error);
    // Key riêng bị từ chối hay hết hạn mức là việc của người đó; key chung thì là việc của admin.
    const ownKey = keySource === "user" && SHARED_KEY_CALL_FAILURES.has(reason);
    if (reason !== "aborted") (w.errors ?? noErrorReporter).report({ kind: ownKey ? "input" : "external", tool: "worklog-assistant", code: "ai_failed", detail: reason, userId });
    return { ok: false, reason: keySource === "app" && SHARED_KEY_CALL_FAILURES.has(reason) ? "failed" : reason, keySource };
  }
}

/** Một lần gọi AI có đo thời gian (222). `keySource` vắng: không biết key của ai thì coi như key chung. */
function measuredAiCall<T>(calls: ExternalCalls = noExternalCalls, tool: string, keySource: AiKeySource | undefined, call: () => Promise<T>): Promise<T> {
  return measuredCall(calls, "ai", tool, call, { value: () => "ok", error: (e) => (e instanceof AiCallFailure ? aiOutcomeOf(e.reason, keySource === "user") : "failed") });
}

/** (114 D-4) Lỗi gọi bằng key chung không do người dùng sửa được ở trang Key AI: đổi thành `failed` ("báo admin"). */
const SHARED_KEY_CALL_FAILURES: ReadonlySet<DraftAiFailureReason> = new Set<DraftAiFailureReason>(["key_rejected", "access_denied", "rate_limited"]);

/**
 * Adapter `DraftAssistantAi` (095 D-7, công thức 073; 114 luật key chung): `resolveForUser` → lý do key, hoặc một lần `provider.call` với
 * credential của key đã chọn, hạn 60 giây, signal của request (`callWithUserAiKey`). `status` = `ready` khi có key riêng hoặc key chung dùng được.
 * (115) Mọi lần giải key của Worklog Assistant dùng tính năng `WORKLOG_AI_FEATURE` của danh mục key chung.
 */
export function draftAssistantAiOf(w: UserAiWiring): DraftAssistantAi {
  return {
    status: (userId) => {
      const r = w.credentials.resolveForUser(userId, WORKLOG_AI_FEATURE);
      return r.ok ? "ready" : r.reason;
    },
    draft: (userId, request, options) => callWithUserAiKey(w, WORKLOG_AI_FEATURE, userId, request, DRAFT_AI_TIMEOUT_MS, options.signal),
  };
}

/**
 * Adapter `InstructionReviewAi` (098 D-4): cùng công thức với `draftAssistantAiOf` (`callWithUserAiKey`), hạn
 * `INSTRUCTION_REVIEW_TIMEOUT_MS`. Không kiểm key trước (không có `status`).
 */
export function instructionReviewAiOf(w: UserAiWiring): InstructionReviewAi {
  return { review: (userId, request, options) => callWithUserAiKey(w, WORKLOG_AI_FEATURE, userId, request, INSTRUCTION_REVIEW_TIMEOUT_MS, options.signal) };
}

function draftAiReasonOf(error: unknown): DraftAiFailureReason {
  if (!(error instanceof AiCallFailure)) return "failed";
  switch (error.reason) {
    case "process_failed":
    case "credential_unsupported":
      return "failed";
    default:
      return error.reason;
  }
}

/**
 * Provider AI soạn nháp của app fake (095 D-10): `FakeAiProvider` đọc bước tiếp theo của kịch bản harness. Mỗi lần gọi: `calls + 1`,
 * `lastModel` = model của key, `lastExamples` = mảng `examples` của `content` (099 D-8); `{ fail }` → `AiCallFailure(fail)`, hết hàng đợi → `AiCallFailure("process_failed")`.
 */
function fakeDraftAiProvider(script: WorklogAiScript): AiProvider {
  return new FakeAiProvider({
    id: "worklog-ai-fake",
    acceptsCredential: true,
    script: (request) => {
      const model = request.credential?.model ?? null;
      const step = script.next(model, request.content);
      if (step === null) return new AiCallFailure("process_failed");
      if ("fail" in step) return new AiCallFailure(step.fail);
      return { output: step.output, model };
    },
  });
}

/** Kho bí mật AI (067): dùng chung hai nhánh; chỉ khác kernel bí mật (khoá chủ file thật hay trong bộ nhớ, 087) và gateway LiteLLM (068: adapter thật hay `FakeAiGateway`). */
function wireAiSecrets(w: { storage: Database; settings: SettingStore; clock: Clock; cipher: SecretCipher; gateway: AiGatewayModels; log: (line: string) => void }): {
  api: AiSettingsApiDeps;
  account: AccountAiKeyApiDeps;
  credentials: AiCredentialSource;
  userCredentials: UserAiCredentialSource;
  /** (176) Cùng luật key chung, danh mục riêng chỉ có `SLACK_CATCHUP_AI_FEATURE` (chưa có công tắc ở Cài đặt AI). */
  catchupCredentials: UserAiCredentialSource;
  readState: ReadAiSecretsState;
  provider: AiProviderSetting;
  probe: AiProviderProbe;
} {
  const deps: AiSecretsDeps = { repository: new SqliteAiSecretRepository(w.storage), cipher: w.cipher, clock: w.clock, log: w.log };
  const credentials = new ResolveAiCredential(deps);
  // (115) Phạm vi key chung: danh mục do nền tảng khai (`SHARED_KEY_FEATURES`), lưu ở `SettingStore`; một đối tượng cho mọi use case.
  const sharedScope = new SharedKeyScopeSetting(w.settings, SHARED_KEY_FEATURES);
  const userCredentials = new ResolveUserAiCredential(deps, sharedScope);
  const provider = new AiProviderSetting(w.settings);
  const checkConnection = new CheckAiConnection({ ...deps, credentials, gateway: w.gateway });
  return {
    api: {
      getSettings: new GetAiSettings(deps, baseUrlFingerprint),
      saveBaseUrl: new SaveAiBaseUrl(deps),
      saveAppKey: new SaveAppAiKey(deps),
      deleteAppKey: new DeleteAppAiKey(deps, provider),
      checkConnection,
      getProvider: new GetAiProvider(deps, provider),
      selectProvider: new SelectAiProvider(deps, provider),
      getSharedKeyScope: new GetSharedKeyScope(sharedScope),
      setSharedKeyScope: new SetSharedKeyScope(deps, sharedScope),
    },
    // (073) Key AI cá nhân: cùng kho, cùng `CheckAiConnection` (chủ key `user:<id>` dựng từ userId của phiên).
    account: {
      getKey: new GetUserAiKey(deps),
      saveKey: new SaveUserAiKey(deps),
      deleteKey: new DeleteUserAiKey(deps),
      checkKey: new CheckUserAiConnection(checkConnection),
      // (114) Key đang dùng theo key (luật key chung, như `resolveForUser` với tính năng trong phạm vi); (115) + tính năng bị tắt.
      getKeyInUse: new GetAiKeyInUse(deps, sharedScope),
    },
    credentials,
    userCredentials,
    catchupCredentials: new ResolveUserAiCredential(deps, new SharedKeyScopeSetting(w.settings, [SLACK_CATCHUP_AI_FEATURE])),
    readState: new ReadAiSecretsState(deps),
    provider,
    // (072) Kiểm môi trường dùng chung `CheckAiConnection` với nút "Kiểm thử" 068 (một dòng `CHECK` mỗi lần, `by=system`).
    probe: buildAiProviderProbe({ provider, checkConnection }),
  };
}

/**
 * Ánh xạ kết quả kiểm thử kết nối 068 sang mã của Operations (072, D-1): bỏ `models`, `truncated`, `source`; `modelListed` vắng
 * (không xảy ra với `saved`) coi là `true`. Không mang model, URL, token, dấu vân, `cause`.
 */
export function aiApiCheckOf(check: AiConnectionCheck): AiApiCheck {
  switch (check.result) {
    case "ok":
      return { status: "ok", modelListed: check.modelListed ?? true };
    case "base_url_not_set":
    case "base_url_needs_reentry":
    case "key_not_set":
    case "key_needs_reentry":
      return { status: "not_configured", reason: check.result };
    case "key_rejected":
    case "access_denied":
    case "not_found":
    case "rate_limited":
    case "gateway_error":
      return { status: "fail", result: check.result, httpStatus: check.status };
    case "bad_response":
      return { status: "fail", result: "bad_response" };
    case "unreachable":
      return { status: "fail", result: "unreachable", network: check.reason };
  }
}

/**
 * Adapter `AiProviderProbe` (072, D-1), dùng cho cả hai nhánh (fake: `CheckAiConnection` trên `FakeAiGateway`). Provider đọc từ
 * setting `ai.provider` (cùng giá trị `GetAiProvider.read().provider`, không cần giải mã credential): `claude-cli` → trả ngay,
 * không gọi gateway; `anthropic-api` → `CheckAiConnection` bằng credential đã lưu (`GET /v1/models`, 15 s, dòng `CHECK by=system`).
 */
export function buildAiProviderProbe(w: { provider: Pick<AiProviderSetting, "read">; checkConnection: Pick<CheckAiConnection, "check"> }): AiProviderProbe {
  return {
    selected: () => w.provider.read(),
    check: async () => {
      if (w.provider.read() !== "anthropic-api") return { provider: "claude-cli" };
      const r = await w.checkConnection.check({}, "system");
      // `invalid_token` chỉ có với token đang gõ (`form`); kiểm bằng key đã lưu không bao giờ gặp.
      return { provider: "anthropic-api", api: r.ok ? aiApiCheckOf(r.check) : { status: "fail", result: "unreachable", network: "network" } };
    },
  };
}

/** `GH_HOST` của chế độ fake: khớp URL trong fixture e2e (008). */
export const FAKE_GH_HOST = "ghes.example";

/** Chu kỳ poll của chế độ fake (009): ngưỡng trễ = 3 × giá trị này. */
export const FAKE_POLL_INTERVAL_MIN = 5;

/** Đường dẫn file cấu hình Claude CLI hiện trên trang tình trạng ở chế độ fake. */
export const FAKE_CLAUDE_CLI_CONFIG_PATH = "/fake/config/claude-cli.local.json";

/** Đường dẫn `config.json` giả của chế độ fake (022). */
export const FAKE_CONFIG_FILE = "/fake/data/config.json";

/** Project cố định của chế độ fake (005b); chu kỳ chỉ chạy khi test gọi `POST /__test__/poll`. */
export const FAKE_POLL_PROJECT: PollProjectConfig = { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] };

/** Đầu vào nhánh thật: kết quả của `startup()` (storage đã mở, cấu hình đã kiểm) + chỗ tiêm cho test. */
export interface RealWiring {
  config: AppConfig;
  /** Đã mở bằng `openAppStorage(<dataDir>/app.db)`; `Deps.storage` giữ đúng handle này. */
  storage: Database;
  /** Thư mục dữ liệu (đã resolve): chỗ của `secrets/ai-master.key` (067). Bắt buộc, trừ khi test tiêm `masterKeys`. */
  dataDir?: string;
  /** Khoá chủ tiêm vào (chỉ test); có thì `dataDir` không cần cho Kho bí mật AI. */
  masterKeys?: MasterKeyStore;
  /** Mặc định `console.log`. */
  log?: (line: string) => void;
  /** Đường dẫn file log hiển thị ở trang tình trạng (009 Phần B); bỏ trống thì `null`. */
  logFile?: string;
  /** `GH_HOST` để so với URL issue (mặc định đọc từ env; `startup` đã bắt buộc có). */
  ghHost?: string;
  /** Cấu hình `gh` (test trỏ tới fake-gh mức process). */
  gh?: Partial<GhCliConfig>;
  /** Hẹn giờ tiêm vào cho `PollScheduler` (test). */
  schedule?: (fn: () => void, delayMs: number) => () => void;
  /** Hẹn giờ tiêm vào cho bộ tự log worklog (206, test). */
  autoLogSchedule?: (fn: () => void, delayMs: number) => () => void;
  /** Hẹn giờ của việc dọn nội dung (230); mặc định `setTimeout`. */
  cleanupSchedule?: (fn: () => void, delayMs: number) => () => void;
  /** Đường dẫn tuyệt đối `<dataDir>/config.json` cho `/api/onboarding` (022). */
  configFile?: string;
  /** Thông tin bản dựng (020a); bỏ trống thì đọc `build-info.json` ở gốc mã nguồn. */
  buildInfo?: BuildInfo;
  /** Hẹn giờ và chỗ trống tiêm vào cho bản sao định kỳ (156, test); mặc định `setTimeout` và `statfs`. */
  backupSchedule?: (fn: () => void, delayMs: number) => () => void;
  backupFreeBytes?: () => number;
  /** Hẹn giờ tiêm vào cho nhịp đọc máy (222, test). */
  measureSchedule?: (fn: () => void, delayMs: number) => () => void;
  /** Hẹn giờ tiêm vào cho `TranslationWorker` (test); riêng với `schedule` của poller. */
  translationSchedule?: (fn: () => void, delayMs: number) => () => void;
  /** Cổng HTTP của app, để dựng `http://localhost:<port>` cho toast (mặc định `PORT` hoặc 4317). */
  port?: number;
  /** Nền tảng quyết định notifier thật (mặc định `process.platform`). */
  platform?: NodeJS.Platform;
  /** Tiêm notifier (test); bỏ qua thì `PowerShellToastNotifier` trên win32, ngược lại `UnsupportedPlatformNotifier`. */
  notifier?: Notifier;
  /** (071) Dựng provider phía API của job dịch từ tuỳ chọn (chỉ test: `fetch` giả, ghi tuỳ chọn); mặc định `AnthropicApiProvider`. */
  createApiProvider?: (options: AnthropicApiProviderOptions) => AiProvider;
  /** (095) Dựng provider của AI soạn nháp từ tuỳ chọn (chỉ test: `fetch` giả, ghi tuỳ chọn); mặc định `AnthropicApiProvider`. */
  createDraftAiProvider?: (options: AnthropicApiProviderOptions) => AiProvider;
  /** (098) Dựng provider của lần xem lại instruction từ tuỳ chọn (chỉ test: `fetch` giả, ghi tuỳ chọn); mặc định `AnthropicApiProvider`. */
  createInstructionReviewAiProvider?: (options: AnthropicApiProviderOptions) => AiProvider;
  /** (072) `fetch` của adapter `GET /v1/models` (chỉ test: kiểm thử kết nối 068 và mục AI của kiểm môi trường); mặc định `globalThis.fetch`. */
  aiGatewayFetch?: FetchLike;
  /** (125) Thư mục Đợt phát hành (chỉ test); mặc định `WHATS_NEW_BATCH_DIR` (`<release>/apps/app/whats-new`). */
  whatsNewBatchDir?: string;
}

/** Mốc Có gì mới đọc `created_at` qua kho tài khoản của Identity & Access (125, D-3): context Có gì mới không import Identity. */
export function accountCreatedAtOf(accounts: Pick<UserAccountRepository, "findById">): AccountCreatedAtReader {
  return { createdAtOf: (userId) => accounts.findById(userId)?.createdAt ?? null };
}

/** Có gì mới đã lắp (125): use case cho route, catalog (harness nạp lại) và báo cáo lần nạp lúc lắp ráp. */
export interface WiredWhatsNew {
  api: { readonly getUnseen: GetMyUnseenWhatsNew; readonly markSeen: MarkWhatsNewSeen };
  catalog: WhatsNewCatalog;
}

/**
 * Có gì mới (125, D-1, D-2): đọc thư mục đợt **một lần** lúc lắp ráp (cả hai nhánh) bằng bộ đọc 122, in dòng `[whats-new]` qua `log`
 * (nhánh fake truyền log rỗng). Không đọc lại khi đang chạy; harness gọi lại `catalog.load()` để mô phỏng khởi động.
 */
function wireWhatsNew(w: { dir: string; storage: Database; unitOfWork: UnitOfWork; accounts: Pick<UserAccountRepository, "findById">; log: (line: string) => void }): WiredWhatsNew {
  const catalog = new WhatsNewCatalog({ read: () => readWhatsNewBatchDir(w.dir, WHATS_NEW_TOOLS) });
  for (const line of whatsNewLoadLines(catalog.load())) w.log(line);
  const accounts = accountCreatedAtOf(w.accounts);
  const seen = new SqliteWhatsNewSeenRepository(w.storage);
  return {
    api: { getUnseen: new GetMyUnseenWhatsNew(catalog, accounts, seen), markSeen: new MarkWhatsNewSeen(catalog, accounts, seen, w.unitOfWork) },
    catalog,
  };
}

/** Tài khoản và quyền tool cho context Tin nhắn và góp ý (223): context đó không import Identity. */
export function recipientDirectoryOf(w: { accounts: Pick<UserAccountRepository, "list">; readAccess: Pick<ReadUserAccess, "of"> }): RecipientDirectory {
  return {
    list: () =>
      w.accounts.list().map((a) => {
        const access = w.readAccess.of({ userId: a.id, role: a.role });
        return { userId: a.id, username: a.username, isAdmin: a.role === "admin", locked: a.lockedAt !== null, tools: access.kind === "full" ? [] : access.tools.map((g) => g.tool) };
      }),
  };
}

/** Tin nhắn cho member (223, 233, ADR-0087). */
function wireMessages(w: { storage: Database; unitOfWork: UnitOfWork; clock: Clock; signals: ChangeSignals; accounts: Pick<UserAccountRepository, "list">; readAccess: Pick<ReadUserAccess, "of"> }): MessagesApiDeps {
  const messages = new SqliteMessageRepository(w.storage);
  const directory = recipientDirectoryOf(w);
  const tools = GRANTABLE_TOOLS.map((t) => t.id);
  return {
    mine: new MyMessages({ messages, unitOfWork: w.unitOfWork, signals: w.signals }),
    send: new SendMessage({ messages, directory, tools, unitOfWork: w.unitOfWork, clock: w.clock, signals: w.signals }),
    recall: new RecallMessage({ messages, directory, unitOfWork: w.unitOfWork, clock: w.clock, signals: w.signals }),
    audiences: new ListAudiences({ directory, tools }),
    sent: new SentMessages({ messages, directory }),
  };
}

/** Tài khoản và ngày được cấp tool cho context Số đo vận hành (224): context đó không import Identity. */
export function accountDirectoryOf(w: { accounts: Pick<UserAccountRepository, "list">; toolGrantDates: ToolGrantDates }): AccountDirectory {
  return {
    list: () => {
      const grants = w.toolGrantDates.toolGrantDates();
      return w.accounts.list().map((a) => {
        const isAdmin = a.role === "admin";
        return { userId: a.id, username: a.username, isAdmin, locked: a.lockedAt !== null, tools: isAdmin ? [] : grants.filter((g) => g.userId === a.id).map(({ tool, grantedAt }) => ({ tool, grantedAt })) };
      });
    },
  };
}

/** Đếm lượt dùng (220) và đọc ra cho trang Mức sử dụng (224, ADR-0086). `log` của nhánh fake là rỗng. */
function wireUsage(w: { storage: Database; unitOfWork: UnitOfWork; clock: Clock; settings: SettingStore; accounts: Pick<UserAccountRepository, "list">; toolGrantDates: ToolGrantDates; log: (line: string) => void }): { api: Omit<Deps["usage"], "boardOpened">; repository: SqliteUsageRepository } {
  const repository = new SqliteUsageRepository(w.storage);
  const record = new RecordUsage({ usage: repository, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log, sqliteCodeOf: (e) => classifyStorageFailure(e)?.sqliteCode });
  const thresholds = new UsageThresholdSetting(w.settings);
  const tools = USAGE_TOOLS.map((id) => ({ id, adminOnly: isAdminOnlyTool(id) }));
  const overview = new GetUsageOverview({ usage: repository, accounts: accountDirectoryOf(w), thresholds, tools, unitOfWork: w.unitOfWork, clock: w.clock });
  return { api: { record, overview, thresholds }, repository };
}

/** Ghi lỗi của app (221, ADR-0086). `log` của nhánh fake là rỗng. */
function wireErrors(w: { storage: Database; unitOfWork: UnitOfWork; clock: Clock; log: (line: string) => void }): { api: Deps["errors"]; record: RecordErrors; repository: SqliteErrorLogRepository } {
  const sqliteCodeOf = (e: unknown): number | undefined => classifyStorageFailure(e)?.sqliteCode;
  const repository = new SqliteErrorLogRepository(w.storage);
  const record = new RecordErrors({ errors: repository, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log, sqliteCodeOf });
  return { api: { ...createErrorWatch({ record, sqliteCodeOf }), stop: () => record.stop() }, record, repository };
}

/** Đọc sổ lỗi cho trang Lỗi (225). `pollIntervalMin`: lỗi quét GitHub thưa theo chu kỳ này vẫn là một sự cố. */
function wireErrorOverview(w: { storage: Database; errors: SqliteErrorLogRepository; unitOfWork: UnitOfWork; clock: Clock; accounts: Pick<UserAccountRepository, "list">; toolGrantDates: ToolGrantDates; pollIntervalMin: number }): ErrorOverviewApiDeps & { ongoing: GetOngoingOutages } {
  // Đã báo ai (234): kho tin nhắn của context Tin nhắn và góp ý, chỉ đọc.
  const messages = new SqliteMessageRepository(w.storage);
  const told: ToldLog = { since: (since) => messages.aboutSince(since) };
  const deps = { errors: w.errors, accounts: accountDirectoryOf(w), told, unitOfWork: w.unitOfWork, clock: w.clock, pollIntervalMin: w.pollIntervalMin };
  return { overview: new GetErrorOverview(deps), person: new GetPersonErrors(deps), ongoing: new GetOngoingOutages(deps) };
}

/** Board có người mở hôm nay, và board không ai mở (228, ADR-0086). `log` của nhánh fake là rỗng. */
function wireBoardWatch(w: { storage: Database; tracking: TrackingRepository; jobs: TranslationJobRepository; audience: ProjectAudience; unitOfWork: UnitOfWork; clock: Clock; log: (line: string) => void }): { idle: IdleBoardsQuery; opened: UsageApiDeps["boardOpened"] } {
  const opens = new SqliteBoardOpenLog(w.storage);
  const record = new RecordBoardOpen({ repository: w.tracking, opens, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log });
  return { idle: new IdleBoardsQuery({ ...w, opens }), opened: (viewer, scope, screen) => record.execute(viewer, scope, screen) };
}

/** Trang Dữ liệu (228). `backups`: cỡ thư mục sao lưu, `null` khi không có thư mục dữ liệu (app fake). */
function wireDataOverview(w: { storage: Database; speed: SqliteSpeedRepository; boards: IdleBoards; backups: () => BackupFilesSize | null; unitOfWork: UnitOfWork; clock: Clock }): DataOverviewApiDeps {
  return { overview: new GetDataOverview({ ...w, storage: new SqliteStorageSizes(w.storage), kindOf: dataKindOf }) };
}

/** Đọc số đo tốc độ và máy cho trang Tốc độ (226), ghép với lượt dùng, sự cố đang diễn ra và hàng đợi dịch. */
function wireSpeedOverview(w: { speed: SqliteSpeedRepository; usage: SqliteUsageRepository; settings: SettingStore; outages: GetOngoingOutages; queue: TranslateQueue; unitOfWork: UnitOfWork; clock: Clock }): SpeedOverviewApiDeps {
  const thresholds = new SpeedThresholdSetting(w.settings);
  return { overview: new GetSpeedOverview({ ...w, thresholds }), thresholds };
}

/** Trang Cần xử lý, số ở menu, và thông báo việc nặng trên máy chạy app (227). `maxAgeMs`: số ở menu được cũ bao lâu. */
function wireAttention(w: {
  speed: SpeedOverviewApiDeps["overview"]; errorOverview: ErrorOverviewApiDeps["overview"]; usage: UsageOverviewApiDeps["overview"]; backupStatus: () => BackupStatus | null;
  boards: IdleBoards; notifier: Notifier; baseUrl: string; settings: SettingStore; errors: ErrorReporter; clock: Clock; log: (line: string) => void; maxAgeMs?: number;
}): AttentionApiDeps & { notify: NotifySevere } {
  const { speed, usage, settings, errors, clock, log, maxAgeMs } = w;
  const backup: BackupHealth = { failure: () => w.backupStatus() };
  const attention = new GetAttention({ speed, errors: w.errorOverview, usage, backup, boards: w.boards, clock });
  return {
    board: new AttentionBoard({ attention, clock, ...(maxAgeMs !== undefined ? { maxAgeMs } : {}) }),
    notify: new NotifySevere({ speed, backup, notifier: machineNotifierOf(w.notifier, w.baseUrl), settings, errors, clock, log }),
  };
}

/** Nối thông báo của nền tảng sang bộ gửi toast có sẵn: context Số đo vận hành không import tool (L20). */
export function machineNotifierOf(notifier: Notifier, baseUrl: string): MachineNotifier {
  return {
    show: async ({ title, body, path: page }) => {
      try {
        await notifier.notify({ title, body, openUrl: `${baseUrl}${page}` });
        return { kind: "shown" };
      } catch (e) {
        const reason = e instanceof ToastFailure ? e.reason : "internal";
        return reason === "unsupported_platform" ? { kind: "unsupported" } : { kind: "failed", reason };
      }
    },
  };
}

/**
 * Đo tốc độ và máy (222, ADR-0086). `log` của nhánh fake là rỗng. Phải lắp trước mọi cổng hệ ngoài vì `calls` bọc chúng. Nhịp đọc máy
 * (`MeasureMachine`) chỉ lắp ở nhánh thật; nhánh fake ghi khi harness hỏi.
 */
function wireSpeed(w: { storage: Database; unitOfWork: UnitOfWork; clock: Clock; log: (line: string) => void }): SpeedWatch & { record: RecordSpeed; repository: SqliteSpeedRepository } {
  const repository = new SqliteSpeedRepository(w.storage);
  const record = new RecordSpeed({ speed: repository, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log, sqliteCodeOf: (e) => classifyStorageFailure(e)?.sqliteCode });
  return { ...createSpeedWatch({ record }), record, repository };
}

/** Job dịch vừa tới lượt sau khi chờ (222). */
const translateWaitOf = (record: RecordSpeed) => (waitedMs: number): void => record.record({ ...TRANSLATE_WAIT, ms: waitedMs, outcome: "ok" });

/** Danh sách model của gateway: chỉ trừ thời gian chờ khỏi route, không tính vào tỷ lệ AI hỏng, vì phần lớn là admin đang thử địa chỉ hay key (222). */
const waitedGateway = (gateway: AiGatewayModels, calls: ExternalCalls): AiGatewayModels => ({
  list: (target, opts) => waitedCall(calls, "ai", "admin", () => gateway.list(target, opts)),
});

/** Ánh xạ cấu hình app sang tham số thuần của `PollCycle` (005b). */
function toPollProjectConfig(project: AppConfig["projects"][number]): PollProjectConfig {
  const { owner, ownerType, number, statusField, closedStatuses } = project;
  return { owner, ownerType, number, statusField, closedStatuses: [...closedStatuses] };
}

interface RoundWiring {
  github: GitHubGateway;
  repository: SqliteTrackingRepository;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  configuredProjects: ConfiguredProjects;
  pollRecords: PollRecordStore;
  /** Báo UI sau mỗi vòng poll, mọi kết quả kể cả FAIL (052, D-3). */
  signals: ChangeSignals;
  errors: ErrorReporter;
}

/** Tracking (013a): vòng poll tuần tự mọi project đang theo dõi, bọc bộ ghi bản ghi poll (gộp + theo project). */
function wirePollRound(w: RoundWiring): PollRecorder {
  const pollRound = new PollRound({
    projects: w.configuredProjects,
    clock: w.clock,
    createCycle: (project) =>
      new PollCycle({
        github: w.github,
        repository: w.repository,
        unitOfWork: w.unitOfWork,
        publisher: w.bus,
        clock: w.clock,
        project,
        classifyStorageError: classifyStorageFailure,
      }),
  });
  // Vòng poll xong (kể cả ném lỗi) → tín hiệu; trạm gộp 200 ms nên bản ghi poll đã lưu trước khi phát.
  const round = {
    run: async () => {
      try {
        const report = await pollRound.run();
        for (const project of report.projects) {
          const error = pollErrorOf(project.report);
          if (error !== null) w.errors.report(error);
        }
        return report;
      } catch (e) {
        w.errors.report(POLL_ROUND_FAILED);
        throw e;
      } finally {
        w.signals.signal(SIGNAL_POLL_ROUND);
      }
    },
  };
  return new PollRecorder({ round, store: w.pollRecords, projectRecords: w.repository, clock: w.clock });
}

interface ToastWiring {
  storage: Database;
  tracking: TrackingRepository;
  jobs: TranslationJobRepository;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  notifier: Notifier;
  baseUrl: string;
  log: (line: string) => void;
  errors: ErrorReporter;
}

/** Notification (007, ADR-0016): ghi nhận trong transaction của `TranslationReady`, rồi đánh thức bộ gửi (chạy ngoài transaction). */
function wireToasts(w: ToastWiring): ToastDispatcher {
  const repository = new SqliteToastRepository(w.storage);
  const dispatcher = new ToastDispatcher({
    repository,
    reader: new IssueToastContentReader(w.tracking, w.jobs),
    notifier: w.notifier,
    unitOfWork: w.unitOfWork,
    clock: w.clock,
    baseUrl: w.baseUrl,
    log: w.log,
    errors: w.errors,
    classifyStorageError: classifyStorageFailure,
  });
  // 120a (ADR-0056 QĐ 2): gỡ board → xoá toast của issue bị xoá (cùng transaction với RemoveProject).
  w.bus.subscribe("ProjectRemoved", new DropToastsOnProjectRemoved(repository).handle);
  const record = new RecordToastOnTranslationReady(repository, w.clock);
  w.bus.subscribe("TranslationReady", (event) => {
    record.handle(event);
    dispatcher.nudge();
  });
  return dispatcher;
}

/** Tracking (006b): bản dịch mới làm issue chưa đọc (cùng transaction với worker) + use case đánh dấu. */
function wireReadState(w: { tracking: TrackingRepository; unitOfWork: UnitOfWork; bus: InProcessEventBus; clock: Clock; storage: Database }): Deps["readState"] {
  w.bus.subscribe("TranslationReady", new MarkUnreadOnTranslationReady(w.tracking).handle);
  // 105: login vừa được assign → người xem đã khớp có dấu "vừa được assign" (cùng transaction với PollCycle).
  w.bus.subscribe("IssueAssigneesChanged", new MarkUnreadOnAssigneesAdded({ repository: w.tracking, owners: githubLoginOwnersOf(w.storage) }).handle);
  // 006b: huỷ dịch → issue không theo dõi nữa (cùng transaction với use case huỷ, ADR-0011).
  w.bus.subscribe("IssueTranslationCancelled", new UnlistenOnTranslationCancelled(w.tracking).handle);
  // 029: admin đầu tiên nhận lựa chọn project đang xem của người xem `local` (cùng transaction với SetUpFirstAdmin).
  w.bus.subscribe("FirstAdminCreated", new AdoptLocalViewingProject(w.tracking).handle);
  // 103: tài khoản mới có mốc đọc = lúc tạo (cùng transaction với use case tạo tài khoản).
  w.bus.subscribe("AccountCreated", new StartViewerReadState(w.tracking).handle);
  const deps = { repository: w.tracking, unitOfWork: w.unitOfWork, clock: w.clock };
  return {
    markRead: new MarkIssueRead(deps),
    markUnread: new MarkIssueUnread(deps),
    markAllRead: new MarkAllRead(deps),
    relisten: new RelistenIssue(deps),
    // 106: Quan tâm / Bỏ quan tâm (bản ghi tay theo người xem, không event).
    markInterested: new MarkIssueInterested(deps),
    removeInterest: new RemoveIssueInterest(deps),
    // 111: Ghim / Bỏ ghim ở Inbox (theo người xem, ghim mới ghi Quan tâm tay `on` cùng transaction, không event).
    pinInbox: new PinInboxIssue(deps),
    unpinInbox: new UnpinInboxIssue(deps),
  };
}

/** 105 (D-3): adapter `GitHubLoginOwners` (Tracking) bọc truy vấn đọc Identity & Access (cùng DB). */
function githubLoginOwnersOf(storage: Database): GitHubLoginOwners {
  const logins = new SqliteMatchedGitHubLogins(storage);
  return {
    matchedViewersOf: (loginKeys) => logins.matchedUserIdsOf(loginKeys).map(viewerIdOf),
    possibleViewersOf: (loginKeys) => logins.possibleUserIdsOf(loginKeys).map(viewerIdOf),
  };
}

interface QueueControlWiring {
  reader: TrackingIssueContentReader;
  jobs: TranslationJobRepository;
  unitOfWork: UnitOfWork;
  bus: InProcessEventBus;
  clock: Clock;
  pause: QueuePauseStore;
  worker: TranslationWorker;
  log: (line: string) => void;
}

/** Translation (006b): huỷ / dịch lại / tạm dừng; sau commit abort job đang chạy và nudge worker. */
function wireQueueControl(w: QueueControlWiring): Deps["queue"] {
  const cancel = new CancelIssueTranslation({ reader: w.reader, jobs: w.jobs, unitOfWork: w.unitOfWork, publisher: w.bus, clock: w.clock });
  const retry = new RetryFailedJob({ jobs: w.jobs, unitOfWork: w.unitOfWork, clock: w.clock });
  const pause = new PauseQueue({ store: w.pause, log: w.log });
  const resume = new ResumeQueue({ store: w.pause, log: w.log });
  return {
    cancelIssueTranslation: (issueId) => {
      const result = cancel.run(issueId); // đã commit
      if (result.kind === "ok") {
        w.worker.abortJobs(result.runningJobIds);
        w.worker.nudge();
      }
      return result;
    },
    retryFailedJob: (jobId, requester) => {
      const result = retry.run(jobId, requester);
      if (result === "ok") w.worker.nudge();
      return result;
    },
    pause: () => pause.run(),
    resume: () => {
      resume.run();
      w.worker.nudge();
    },
  };
}

function pushMetricsOf(push: { pushHub: PushHub; requestRateMeter: RequestRateMeter }): { connections: number; requestsPerSecond: number } {
  return { connections: push.pushHub.connectionCount(), requestsPerSecond: push.requestRateMeter.requestsPerSecond() };
}

/** Bọc một hàm bất đồng bộ: xong (kể cả lỗi) thì báo UI (052). */
function signalAfter<A extends unknown[], R>(fn: (...args: A) => Promise<R>, signals: ChangeSignals, topics: readonly string[]): (...args: A) => Promise<R> {
  return async (...args) => {
    try {
      return await fn(...args);
    } finally {
      signals.signal(topics);
    }
  };
}

/** Nơi DUY NHẤT quyết định adapter thật hay fake. Nhánh thật cần `real` (từ `startup()`). */
export function buildDeps(mode: string | undefined, real?: RealWiring): Deps {
  if (mode === "fake") {
    const fakeGitHub = new FakeGitHub();
    const harnessBuildInfo = new HarnessBuildInfo();
    const harnessBackupStatus = new HarnessBackupStatus();
    const notifier = new RecordingNotifier();
    const clock = new ControllableClock();
    // Fake dùng SQLite thật trong bộ nhớ (ADR-0008), không đụng tới dataDir.
    const storage = openAppStorage({ path: ":memory:" });
    const trackingRepository = new SqliteTrackingRepository(storage);
    const unitOfWork = new SqliteUnitOfWork(storage);
    const errors = wireErrors({ storage, unitOfWork, clock, log: () => {} });
    const speed = wireSpeed({ storage, unitOfWork, clock, log: () => {} });
    const github = measuredGitHub(fakeGitHub, speed.calls);
    const bus = new InProcessEventBus();
    const pushHub = createPushHub();
    wireTranslatorSignals(bus, pushHub);
    const jobs = new SqliteTranslationJobRepository(storage);
    bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs, new TrackingIssueContentReader(trackingRepository)).handle);
    // 120a (ADR-0056 QĐ 2): gỡ board → huỷ job + xoá bản dịch của issue bị xoá (cùng transaction với RemoveProject).
    bus.subscribe("ProjectRemoved", new PurgeTranslationsOnProjectRemoved(jobs).handle);
    const settings = new SqliteSettingStore(storage);
    const pollRecords = new SettingPollRecordStore(settings);
    const engineRuns = new SettingEngineRunRecordStore(settings);
    // 013a: project nằm trong bảng; fake đồng bộ `[FAKE_POLL_PROJECT]` như khi khởi động, harness đồng bộ lại theo yêu cầu.
    const configuredProjects = new SqliteConfiguredProjects(trackingRepository);
    const syncProjects = new SyncConfiguredProjects({ repository: trackingRepository, unitOfWork, clock });
    syncProjects.run([FAKE_POLL_PROJECT]);
    // 105 (D-4): chạy bù chỉ mục mention trước poller (DB fake rỗng: không làm gì).
    new IndexContentMentions({ repository: trackingRepository, unitOfWork, log: () => {} }).run();
    new StartClosedSince({ repository: trackingRepository, unitOfWork, clock, log: () => {} }).run();
    const projects: HarnessProjects = {
      list: () => configuredProjects.list(),
      sync: (configured) => syncProjects.run(configured),
      reset: () => {
        syncProjects.run([FAKE_POLL_PROJECT]);
        // 058: project mặc định có tên "Fake Project" ngay sau reset (như board fake), không đợi chu kỳ poll.
        trackingRepository.setProjectTitle("org:fake/1", "Fake Project");
      },
    };
    const recordedPollCycle = wirePollRound({ github, repository: trackingRepository, unitOfWork, bus, clock, configuredProjects, pollRecords, signals: pushHub, errors: errors.api.reporter });
    const claudeCliProbe = new ScriptedClaudeCliProbe();
    // Kho bí mật AI dựng trước worker: bộ chọn engine fake đọc provider + credential thật (071, D-9).
    // 087: một khoá chủ giả + một cipher cho cả process; harness master-key tác động đúng instance này (mọi loại bí mật).
    const aiMasterKeys = new InMemoryMasterKeyStore();
    const secrets = secretKernelOf(aiMasterKeys);
    const aiGateway = new FakeAiGateway();
    const aiSecrets = wireAiSecrets({ storage, settings, clock, cipher: secrets.cipher, gateway: waitedGateway(aiGateway, speed.calls), log: () => {} });
    const fakeJira = new FakeJiraGateway();
    const reminderSwitch = new ReminderAutoRefreshSwitch();
    // (072) Mục AI của kiểm môi trường: cùng adapter như nhánh thật, trên `FakeAiGateway` (harness đếm lần gọi).
    const environmentChecks = new EnvironmentChecks({ github, claude: claudeCliProbe, ai: aiSecrets.probe, clock });
    const scriptedTranslator = new ScriptedTranslator(new FakeTranslator());
    const engineCalls = new EngineCallLog();
    const translationEngines = buildFakeTranslationEngines({
      storage, clock, provider: aiSecrets.provider, credentials: aiSecrets.credentials, userCredentials: aiSecrets.userCredentials, inner: scriptedTranslator, calls: engineCalls, externalCalls: speed.calls,
    });
    // Worker không tự chạy và không recover tự động: e2e gọi `POST /__test__/translate` (drain) cho tất định.
    const pauseStore = new SettingQueuePauseStore(settings);
    const translationWorker = new TranslationWorker({
      repository: jobs,
      reader: new TrackingIssueContentReader(trackingRepository),
      engines: translationEngines,
      unitOfWork,
      publisher: bus,
      clock,
      pause: pauseStore,
      concurrency: () => 2,
      policy: DEFAULT_RETRY_POLICY,
      log: () => {},
      engineRuns,
      classifyStorageError: classifyStorageFailure,
      signals: pushHub,
      errors: errors.api.reporter,
      onJobStarted: translateWaitOf(speed.record),
    });
    const translateNowUseCase = new TranslateNow({
      reader: new TrackingIssueContentReader(trackingRepository), jobs, unitOfWork, clock, keyCheck: jobKeyCheckOf({ provider: aiSecrets.provider, userCredentials: aiSecrets.userCredentials }),
    });
    const openIssueUseCase = new LoadIssueOnDemand({ github, repository: trackingRepository, unitOfWork, publisher: bus, clock, host: FAKE_GH_HOST, calls: speed.calls });
    const readState = wireReadState({ tracking: trackingRepository, unitOfWork, bus, clock, storage });
    const memberProjectOwners = new SettingMemberProjectOwners(settings);
    const inspectUseCase = new InspectProject({ repository: trackingRepository, github, ghHost: FAKE_GH_HOST, owners: memberProjectOwners });
    const addProjectUseCase = new AddProject({ repository: trackingRepository, unitOfWork, ghHost: FAKE_GH_HOST, owners: memberProjectOwners, publisher: bus, clock });
    const selectViewingProjectUseCase = new SelectViewingProject({ repository: trackingRepository, unitOfWork, clock });
    const saveClaimableStatusesUseCase = new SaveClaimableStatuses({ repository: trackingRepository, unitOfWork, clock });
    const saveBacklogFilterUseCase = new SaveBacklogFilter({ repository: trackingRepository, unitOfWork, clock });
    const queue = wireQueueControl({
      reader: new TrackingIssueContentReader(trackingRepository), jobs, unitOfWork, bus, clock, pause: pauseStore, worker: translationWorker, log: () => {},
    });
    const fakePort = Number(process.env.PORT ?? 4317);
    const harnessNetwork = new HarnessNetwork();
    const addresses = createAppAddresses(harnessNetwork.get, fakePort);
    const toastDispatcher = wireToasts({
      storage, tracking: trackingRepository, jobs, unitOfWork, bus, clock, notifier,
      baseUrl: addresses.local(),
      log: () => {},
      errors: errors.api.reporter,
    });
    const addressOverride = new ClientAddressOverride();
    const wiredIdentity = wireIdentity({
      storage, unitOfWork, bus, clock, hasher: new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS), serverLogin: createServerGitHubLogin(github), githubUsers: createGitHubUserDirectory(github), port: fakePort, log: () => {},
      trackedProjects: trackingRepository, inviteBaseUrl: addresses.share, networkMode: harnessNetwork.get,
      clientAddress: (c) => addressOverride.resolve(c, clientAddressOf),
    });
    // 029 D-14: app fake khởi động đã có admin mặc định `fake-user` (và `/reset` tạo lại).
    const identityHarnessDeps = identityHarness({
      storage, clock, accounts: wiredIdentity.accounts, sessions: wiredIdentity.sessions, tokens: wiredIdentity.tokens, hasher: wiredIdentity.hasher, setUserAccess: wiredIdentity.setUserAccess,
      throttle: wiredIdentity.throttle, signupThrottle: wiredIdentity.signupThrottle, unitOfWork, events: bus, log: wiredIdentity.api.log, cookieName: wiredIdentity.api.cookieName, address: addressOverride,
    });
    identityHarnessDeps.ensureDefault();
    // 125 (D-8): thư mục đợt giả riêng (mặc định không có đợt nào), không bao giờ đọc `apps/app/whats-new` của repo.
    const whatsNewDir = new FakeWhatsNewBatchDir();
    const whatsNew = wireWhatsNew({ dir: whatsNewDir.dir, storage, unitOfWork, accounts: wiredIdentity.accounts, log: () => {} });
    const usage = wireUsage({ storage, unitOfWork, clock, settings, accounts: wiredIdentity.accounts, toolGrantDates: wiredIdentity.toolGrantDates, log: () => {} });
    const errorOverview = wireErrorOverview({ storage, errors: errors.repository, unitOfWork, clock, accounts: wiredIdentity.accounts, toolGrantDates: wiredIdentity.toolGrantDates, pollIntervalMin: FAKE_POLL_INTERVAL_MIN });
    const boardWatch = wireBoardWatch({ storage, tracking: trackingRepository, jobs, audience: translatorProjectAudienceOf(wiredIdentity.projectAudience), unitOfWork, clock, log: () => {} });
    const speedOverview = wireSpeedOverview({ speed: speed.repository, usage: usage.repository, settings, outages: errorOverview.ongoing, queue: { now: () => ({ ...translationWorker.queueNow(), idleBoards: boardWatch.idle.waiting() }) }, unitOfWork, clock });
    const dataOverview = wireDataOverview({ storage, speed: speed.repository, boards: boardWatch.idle, backups: () => null, unitOfWork, clock });
    // Số ở menu luôn tính lại: e2e dựng số liệu rồi đọc ngay.
    const attention = wireAttention({ speed: speedOverview.overview, errorOverview: errorOverview.overview, usage: usage.api.overview, boards: boardWatch.idle, backupStatus: () => harnessBackupStatus.get(), notifier, baseUrl: addresses.local(), settings, errors: errors.api.reporter, clock, log: () => {}, maxAgeMs: 0 });
    wireProjectAddedGrant(bus, wiredIdentity.grantProjectToAdder);
    const projectRemoval = wireProjectRemoval({ tracking: trackingRepository, storage, unitOfWork, bus, clock, identity: wiredIdentity, log: () => {} });
    const selfGrant = wireSelfGrant({ tracking: trackingRepository, unitOfWork, bus, clock, ghHost: FAKE_GH_HOST, owners: memberProjectOwners, identity: wiredIdentity, log: () => {} });
    const closeRule = wireCloseRule({ tracking: trackingRepository, github, unitOfWork, audience: projectRemoval.audience, log: () => {}, wake: () => {} });
    const contentCleanup = wireContentCleanup({ storage, tracking: trackingRepository, jobs, github, settings, accountNames: translatorAccountNamesOf(wiredIdentity.accounts), unitOfWork, bus, clock, onEnabled: () => {}, log: () => {} });
    const push = buildPush(pushHub, wiredIdentity.api);
    // 092 (D-3, D-11): tự đếm ngày thiếu theo công tắc harness (mặc định tắt, để số lần đọc Jira của 090/091 không đổi).
    // 095 (D-10): AI soạn nháp là `FakeAiProvider` theo kịch bản harness, qua cùng adapter key cá nhân với nhánh thật.
    // 098 (D-8): lần xem lại instruction dùng CHUNG instance đó (cùng hàng đợi, cùng `calls`/`lastModel` của `/__test__/worklog-assistant/ai`).
    const worklogAi = new WorklogAiScript();
    const worklogAiProvider = fakeDraftAiProvider(worklogAi);
    const worklog = wireWorklogAssistant({
      settings, jira: watchJiraErrors(fakeJira, errors.api.reporter, speed.calls), errors: errors.api.reporter, errorsWithin: errors.api.within, log: () => {}, storage, unitOfWork, clock, cipher: secrets.cipher, accounts: wiredIdentity.accounts, sessions: wiredIdentity.sessions,
      readAccess: wiredIdentity.api.readAccess,
      signals: pushHub, autoRefresh: () => reminderSwitch.autoRefresh(), onRefreshed: () => reminderSwitch.recordRefresh(), trustMissingDateQuote: true,
      draftAi: draftAssistantAiOf({ credentials: aiSecrets.userCredentials, provider: worklogAiProvider, errors: errors.api.reporter, calls: speed.calls }),
      instructionReviewAi: instructionReviewAiOf({ credentials: aiSecrets.userCredentials, provider: worklogAiProvider, errors: errors.api.reporter, calls: speed.calls }),
    });
    const fakeSlack = new FakeSlackGateway(...FAKE_SLACK_WORKSPACES);
    const catchupAi = new FakeCatchupAiControl();
    const slackCatchup = wireSlackCatchup({
      storage, settings, unitOfWork, clock, aiSettings: aiSecrets.api.getSettings, slack: measuredSlack(fakeSlack, speed.calls), cipher: secrets.cipher,
      ai: catchupMemoAiOf({ credentials: aiSecrets.catchupCredentials, settings, build: (wiring) => buildFakeCatchupAi({ ...wiring, calls: speed.calls }, catchupAi) }), signals: pushHub, errors: errors.api.reporter, calls: speed.calls, log: () => {},
    });
    return {
      identity: wiredIdentity.api,
      ...push,
      networkMode: harnessNetwork.get,
      addresses,
      invites: wiredIdentity.invites,
      inviteSignup: wiredIdentity.inviteSignup,
      members: wiredIdentity.members,
      aiSettings: aiSecrets.api,
      accountAiKey: aiSecrets.account,
      worklogAssistant: worklog.api,
      todo: wireTodo({ storage, unitOfWork, clock, log: () => {} }),
      slackCatchup,
      catchupMemos: slackCatchup.memoRuns,
      whatsNew: { ...whatsNew.api, batchDir: whatsNewDir.dir },
      messages: wireMessages({ storage, unitOfWork, clock, signals: pushHub, accounts: wiredIdentity.accounts, readAccess: wiredIdentity.api.readAccess }),
      usage: { ...usage.api, boardOpened: boardWatch.opened },
      errors: errors.api,
      errorOverview,
      speedOverview,
      dataOverview,
      attention,
      speed: { around: speed.around, start: () => {}, stop: () => {} },
      aiCredentials: aiSecrets.credentials,
      userAiCredentials: aiSecrets.userCredentials,
      secrets,
      buildInfo: () => harnessBuildInfo.get(),
      translationEngines,
      github: fakeGitHub,
      notifier,
      clock,
      settings,
      storage,
      queries: buildQueries({
        tracking: trackingRepository, jobs, unitOfWork, environmentChecks, pollRecords, engineRuns, clock, configuredProjects,
        pause: pauseStore, retryMaxAttempts: DEFAULT_RETRY_POLICY.maxAttempts, pollIntervalMin: FAKE_POLL_INTERVAL_MIN, ghHost: FAKE_GH_HOST, claudeCliConfigPath: FAKE_CLAUDE_CLI_CONFIG_PATH, logFile: null, configFile: FAKE_CONFIG_FILE, buildInfo: () => harnessBuildInfo.get(), pushMetrics: () => pushMetricsOf(push), aiProvider: () => aiSecrets.provider.read(), backupStatus: () => harnessBackupStatus.get(),
        accountNames: translatorAccountNamesOf(wiredIdentity.accounts), audience: projectRemoval.audience, seen: projectRemoval.seen,
      }),
      readState,
      queue,
      environmentChecks,
      inspectProject: (url, scope) => inspectUseCase.run(url, scope),
      addProject: (input, adder) => addProjectUseCase.run(input, adder),
      memberProjectOwners: memberProjectOwnersDeps(memberProjectOwners, () => {}),
      selfGrantProject: selfGrant.selfGrantProject,
      setProjectRestricted: selfGrant.setProjectRestricted,
      setBoardScan: wireBoardScan({ tracking: trackingRepository, jobs, unitOfWork, bus, clock, onResumed: () => {}, log: () => {} }),
      contentCleanup: contentCleanup.api,
      removeProject: projectRemoval.removeProject,
      previewProjectRemoval: projectRemoval.previewProjectRemoval,
      advanceProjectsSeen: projectRemoval.advanceProjectsSeen,
      inspectCloseRule: closeRule.inspectCloseRule,
      changeCloseRule: closeRule.changeCloseRule,
      selectViewingProject: (viewer, seq, scope) => selectViewingProjectUseCase.select(viewer, seq, scope),
      saveClaimableStatuses: (viewer, seq, statuses, scope) => saveClaimableStatusesUseCase.save(viewer, seq, statuses, scope),
      saveBacklogFilter: (viewer, seq, filter, scope) => saveBacklogFilterUseCase.save(viewer, seq, filter, scope),
      checkEnvironment: () => waitedCall(speed.calls, "ai", "translator", () => environmentChecks.run()),
      translateNow: (issueId, options) => translateNowUseCase.run(issueId, options),
      openIssueByUrl: (url, scope) => openIssueUseCase.open(url, scope),
      loadIssue: (issueId, scope) => openIssueUseCase.load(issueId, scope),
      harness: { storage, github: fakeGitHub, notifier, clock, pollCycle: recordedPollCycle, contentCleanup: contentCleanup.cleanup, claudeCliProbe, projects, environmentChecks, translationWorker, scriptedTranslator, engineCalls, toastDispatcher, buildInfo: harnessBuildInfo, backupStatus: harnessBackupStatus, identity: identityHarnessDeps, push: pushHarness(pushHub), aiSecrets: aiSecretsHarness(aiMasterKeys, aiGateway), network: harnessNetwork, slackCatchup: { slack: fakeSlack, ai: catchupAi, memoRuns: slackCatchup.memoRuns, memos: new SqliteMemoRepository(storage), signals: pushHub, workspaces: new SqliteAllowedWorkspaceRepository(storage), userIdOf: (username: string) => wiredIdentity.accounts.findByUsernameKey(usernameKeyOf(username))?.id ?? null, clock }, worklogAssistant: { jira: fakeJira, reminder: reminderSwitch, shortDays: worklog.shortDays, ai: worklogAi, logBatchGate: worklog.logBatchGate, jiraReads: worklog.jiraReads, autoLog: worklog.autoLog, editExamples: { ...worklog.editExampleSeeding, clock, userIdOf: (username: string) => wiredIdentity.accounts.findByUsernameKey(usernameKeyOf(username))?.id ?? null } }, usage: usageHarness({ record: usage.api.record, repository: usage.repository, unitOfWork, tools: USAGE_TOOLS, userIdOf: (username: string) => wiredIdentity.accounts.findByUsernameKey(usernameKeyOf(username))?.id ?? null }), errors: errorsHarness({ record: errors.record, repository: errors.repository, unitOfWork, tools: KNOWN_TOOLS, userIdOf: (username: string) => wiredIdentity.accounts.findByUsernameKey(usernameKeyOf(username))?.id ?? null }), speed: speedHarness({ record: speed.record, repository: speed.repository, unitOfWork, tools: KNOWN_TOOLS }), attention: attentionHarness(attention), whatsNew: whatsNewHarness({ batchDir: whatsNewDir, catalog: whatsNew.catalog }) },
    };
  }
  if (!real) throw new Error("Nhánh adapter thật cần RealWiring (chạy startup() trước) hoặc APP_ADAPTERS=fake.");
  const { config, storage } = real;
  const clock = systemClock;
  const ghGateway = buildRealGitHubGateway(real.gh ?? {});
  const log = real.log ?? ((line: string) => console.log(line));
  const trackingRepository = new SqliteTrackingRepository(storage);
  const buildInfo = real.buildInfo ?? readBuildInfo();
  const unitOfWork = new SqliteUnitOfWork(storage);
  const errors = wireErrors({ storage, unitOfWork, clock, log });
  const speed = wireSpeed({ storage, unitOfWork, clock, log });
  const github = measuredGitHub(ghGateway, speed.calls);
  const bus = new InProcessEventBus();
  const pushHub = createPushHub();
  wireTranslatorSignals(bus, pushHub);
  const jobs = new SqliteTranslationJobRepository(storage);
  bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs, new TrackingIssueContentReader(trackingRepository)).handle);
  // 120a (ADR-0056 QĐ 2): gỡ board → huỷ job + xoá bản dịch của issue bị xoá (cùng transaction với RemoveProject).
  bus.subscribe("ProjectRemoved", new PurgeTranslationsOnProjectRemoved(jobs).handle);
  const settings = new SqliteSettingStore(storage);
  const pollRecords = new SettingPollRecordStore(settings);
  const engineRuns = new SettingEngineRunRecordStore(settings);
  // 013a: đồng bộ cấu hình vào bảng project (một dòng log), rồi poller và UI chỉ đọc bảng. Poller luôn được dựng (013b): `PollScheduler` nằm im khi chưa có project và thức dậy khi `addProject`.
  const configuredProjects = new SqliteConfiguredProjects(trackingRepository);
  log(formatProjectsSyncLine(new SyncConfiguredProjects({ repository: trackingRepository, unitOfWork, clock }).run(config.projects.map(toPollProjectConfig))));
  // 105 (D-4): chạy bù chỉ mục mention cho nội dung lưu trước 105, một lần, trước khi poller chạy (dòng `[tracking]` khi có).
  new IndexContentMentions({ repository: trackingRepository, unitOfWork, log }).run();
  // 229: issue đã đóng từ trước khi có "Đóng từ lúc" thì tính từ lần khởi động này (kể cả issue đã rời board, poll không thấy nữa).
  new StartClosedSince({ repository: trackingRepository, unitOfWork, clock, log }).run();
  const recordedPollCycle = wirePollRound({ github, repository: trackingRepository, unitOfWork, bus, clock, configuredProjects, pollRecords, signals: pushHub, errors: errors.api.reporter });
  const ghHost = real.ghHost ?? process.env["GH_HOST"] ?? "";
  // 067: khoá chủ là file `<dataDir>/secrets/ai-master.key` (ngoài app.db và backups/); test có thể tiêm `masterKeys`.
  // 087: một khoá chủ + một cipher cho cả process (kernel), mọi loại bí mật dùng chung; tên/vị trí file không đổi.
  const masterKeys = real.masterKeys ?? (real.dataDir ? new FileMasterKeyStore(path.join(real.dataDir, "secrets"), clock) : undefined);
  if (!masterKeys) throw new Error("Nhánh adapter thật cần RealWiring.dataDir (hoặc masterKeys) cho Kho bí mật AI.");
  const secrets = secretKernelOf(masterKeys);
  const aiSecrets = wireAiSecrets({ storage, settings, clock, log, cipher: secrets.cipher, gateway: waitedGateway(new AnthropicApiGatewayModels(real.aiGatewayFetch ? { fetch: real.aiGatewayFetch } : {}), speed.calls) });
  // (072) Kiểm môi trường gồm provider AI: đang dùng API thì mỗi lần kiểm (cả lúc khởi động) gọi `GET /v1/models` một lần.
  const environmentChecks = new EnvironmentChecks({ github, claude: new ClaudeCliConfigProbe(config.claudeCliConfig), ai: aiSecrets.probe, clock });
  // 071 (D-2): engine của job dịch chọn theo provider AI của app mỗi lần chạy job.
  const limitsFile = real.configFile ?? (real.dataDir ? path.join(real.dataDir, CONFIG_FILE_NAME) : undefined);
  const translationEngines = buildRealTranslationEngines({
    configPath: config.claudeCliConfig, storage, clock, provider: aiSecrets.provider, credentials: aiSecrets.credentials, userCredentials: aiSecrets.userCredentials, externalCalls: speed.calls,
    ...(limitsFile ? { limitsFile } : {}),
    ...(real.createApiProvider ? { createApiProvider: real.createApiProvider } : {}),
  });
  const pauseStore = new SettingQueuePauseStore(settings);
  const translationWorker = new TranslationWorker({
    repository: jobs,
    reader: new TrackingIssueContentReader(trackingRepository),
    engines: translationEngines,
    unitOfWork,
    publisher: bus,
    clock,
    pause: pauseStore,
    concurrency: cliConcurrency(config.claudeCliConfig),
    policy: config.translationQueue,
    log,
    engineRuns,
    classifyStorageError: classifyStorageFailure,
    signals: pushHub,
    errors: errors.api.reporter,
    onJobStarted: translateWaitOf(speed.record),
    ...(real.translationSchedule ? { schedule: real.translationSchedule } : {}),
  });
  const translateNowUseCase = new TranslateNow({
    reader: new TrackingIssueContentReader(trackingRepository), jobs, unitOfWork, clock, keyCheck: jobKeyCheckOf({ provider: aiSecrets.provider, userCredentials: aiSecrets.userCredentials }),
  });
  const openIssueUseCase = new LoadIssueOnDemand({
    github,
    repository: trackingRepository,
    unitOfWork,
    publisher: bus,
    clock,
    host: ghHost,
    calls: speed.calls,
  });
  const platform = real.platform ?? process.platform;
  const notifier = real.notifier ?? (platform === "win32" ? new PowerShellToastNotifier() : new UnsupportedPlatformNotifier());
  const readState = wireReadState({ tracking: trackingRepository, unitOfWork, bus, clock, storage });
  const queue = wireQueueControl({
    reader: new TrackingIssueContentReader(trackingRepository), jobs, unitOfWork, bus, clock, pause: pauseStore, worker: translationWorker, log,
  });
  const port = real.port ?? Number(process.env.PORT ?? 4317);
  // 032 (D-5): một nguồn `AppAddresses`: toast mở `localhost` (cookie theo host), link mời dùng địa chỉ chia sẻ.
  const network = config.network ?? LOOPBACK_MODE; // thiếu (config dựng tay trong test) → loopback, an toàn
  const networkMode = () => network;
  const addresses = createAppAddresses(networkMode, port);
  const toastDispatcher = wireToasts({
    storage, tracking: trackingRepository, jobs, unitOfWork, bus, clock, notifier,
    baseUrl: addresses.local(),
    log,
    errors: errors.api.reporter,
  });
  const wiredIdentity = wireIdentity({
    storage, unitOfWork, bus, clock, hasher: new ScryptPasswordHasher(), serverLogin: createServerGitHubLogin(github), githubUsers: createGitHubUserDirectory(github), port, log,
    trackedProjects: trackingRepository, inviteBaseUrl: addresses.share, networkMode,
  });
  aiSecrets.readState.run();
  // 125 (D-1, D-2): đợt đi theo zip release; đọc một lần lúc lắp ráp, dòng `[whats-new]` vào log của app.
  const whatsNewBatchDir = real.whatsNewBatchDir ?? WHATS_NEW_BATCH_DIR;
  const whatsNew = wireWhatsNew({ dir: whatsNewBatchDir, storage, unitOfWork, accounts: wiredIdentity.accounts, log });
  const scheduler = new PollScheduler({
    // Đánh thức worker một lần sau mỗi vòng (mọi transaction đã commit, kể cả FAIL/PARTIAL); handler của bus chỉ ghi DB (ADR-0011).
    runRound: async () => {
      try {
        return await recordedPollCycle.run();
      } finally {
        translationWorker.nudge();
      }
    },
    hasProjects: () => configuredProjects.list().length > 0,
    pollIntervalMin: config.pollIntervalMin,
    log,
    ...(real.schedule ? { schedule: real.schedule } : {}),
  });
  const memberProjectOwners = new SettingMemberProjectOwners(settings);
  const inspectUseCase = new InspectProject({ repository: trackingRepository, github, ghHost, owners: memberProjectOwners });
  const addProjectUseCase = new AddProject({ repository: trackingRepository, unitOfWork, ghHost, owners: memberProjectOwners, publisher: bus, clock });
  wireProjectAddedGrant(bus, wiredIdentity.grantProjectToAdder);
  const projectRemoval = wireProjectRemoval({ tracking: trackingRepository, storage, unitOfWork, bus, clock, identity: wiredIdentity, log });
  const selfGrant = wireSelfGrant({ tracking: trackingRepository, unitOfWork, bus, clock, ghHost, owners: memberProjectOwners, identity: wiredIdentity, log });
  // 120b (D-4): quy tắc đóng mới áp ở vòng quét kế tiếp; đánh thức poller ngay khi quy tắc thật sự đổi (như thêm board).
  const closeRule = wireCloseRule({ tracking: trackingRepository, github, unitOfWork, audience: projectRemoval.audience, log, wake: () => scheduler.wake() });
  const contentCleanup = wireContentCleanup({ storage, tracking: trackingRepository, jobs, github, settings, accountNames: translatorAccountNamesOf(wiredIdentity.accounts), unitOfWork, bus, clock, onEnabled: () => void contentCleanupLoop.runNow(), log });
  const contentCleanupLoop = new ContentCleanupLoop({ cleanup: contentCleanup.cleanup, store: contentCleanup.store, clock, log, errors: errors.api.reporter, ...(real.cleanupSchedule ? { schedule: real.cleanupSchedule } : {}) });
  const selectViewingProjectUseCase = new SelectViewingProject({ repository: trackingRepository, unitOfWork, clock });
  const saveClaimableStatusesUseCase = new SaveClaimableStatuses({ repository: trackingRepository, unitOfWork, clock });
  const saveBacklogFilterUseCase = new SaveBacklogFilter({ repository: trackingRepository, unitOfWork, clock });
  const push = buildPush(pushHub, wiredIdentity.api);
  // 156 (ADR-0062): bản sao định kỳ, chỉ nhánh thật (lifecycle start/stop). Lỗi/hết lỗi thì báo `/status` tải lại.
  const periodicBackup = real.dataDir
    ? new PeriodicBackup({
        dataDir: real.dataDir, database: new SqliteDatabaseBackup(), clock, log, errors: errors.api.reporter,
        onChange: () => pushHub.signal([TRANSLATOR_TOPICS.status]),
        ...(real.backupSchedule ? { schedule: real.backupSchedule } : {}),
        ...(real.backupFreeBytes ? { freeBytes: real.backupFreeBytes } : {}),
      })
    : undefined;
  // 173: gateway đọc từ Cài đặt AI mỗi lần, không giữ lại. 174: cổng Slack thật chỉ đọc. 176: một `AnthropicApiProvider` mỗi memo, qua khoá gateway.
  const slackCatchup = wireSlackCatchup({
    storage, settings, unitOfWork, clock, aiSettings: aiSecrets.api.getSettings, slack: measuredSlack(buildRealSlackGateway(), speed.calls), cipher: secrets.cipher,
    ai: catchupMemoAiOf({ credentials: aiSecrets.catchupCredentials, settings, build: (wiring) => buildRealCatchupAi({ ...wiring, calls: speed.calls }) }), signals: pushHub, errors: errors.api.reporter, calls: speed.calls, log,
  });
  const worklog = wireWorklogAssistant({
    settings, jira: watchJiraErrors(new HttpJiraGateway(), errors.api.reporter, speed.calls), errors: errors.api.reporter, errorsWithin: errors.api.within, log, storage, unitOfWork, clock, cipher: secrets.cipher, accounts: wiredIdentity.accounts, sessions: wiredIdentity.sessions,
    readAccess: wiredIdentity.api.readAccess,
    // 092 (D-3): tự đếm luôn bật; chỉ đọc Jira khi có tab hỏi mà bản đếm đã cũ.
    signals: pushHub, autoRefresh: () => true,
    // 095 (D-7): một `AnthropicApiProvider` cho mọi lượt chat; key cá nhân giải mỗi lần gọi.
    draftAi: draftAssistantAiOf({ credentials: aiSecrets.userCredentials, errors: errors.api.reporter, calls: speed.calls, provider: (real.createDraftAiProvider ?? ((o: AnthropicApiProviderOptions) => new AnthropicApiProvider(o)))(DRAFT_AI_PROVIDER_OPTIONS) }),
    // 098 (D-4): một `AnthropicApiProvider` riêng (90 giây, 8192 token) cho mọi lần xem lại instruction; key cá nhân giải mỗi lần gọi.
    instructionReviewAi: instructionReviewAiOf({
      credentials: aiSecrets.userCredentials,
      errors: errors.api.reporter,
      calls: speed.calls,
      provider: (real.createInstructionReviewAiProvider ?? ((o: AnthropicApiProviderOptions) => new AnthropicApiProvider(o)))(INSTRUCTION_REVIEW_PROVIDER_OPTIONS),
    }),
  });
  // 222: không có thư mục dữ liệu (chỉ xảy ra trong test) thì không đọc máy, chỉ ghi nốt số đo lúc tắt.
  const machine = real.dataDir
    ? new MeasureMachine({ record: speed.record, probe: new NodeMachineProbe(real.dataDir), longestTranslateWait: () => translationWorker.longestWaitMs(), afterBeat: (reading) => void attention.notify.run(reading), ...(real.measureSchedule ? { schedule: real.measureSchedule } : {}) })
    : undefined;
  const measure = { start: () => machine?.start(), stop: () => (machine ? machine.stop() : speed.record.flush()) };
  const usage = wireUsage({ storage, unitOfWork, clock, settings, accounts: wiredIdentity.accounts, toolGrantDates: wiredIdentity.toolGrantDates, log });
  const errorOverview = wireErrorOverview({ storage, errors: errors.repository, unitOfWork, clock, accounts: wiredIdentity.accounts, toolGrantDates: wiredIdentity.toolGrantDates, pollIntervalMin: config.pollIntervalMin });
  const boardWatch = wireBoardWatch({ storage, tracking: trackingRepository, jobs, audience: projectRemoval.audience, unitOfWork, clock, log });
  const speedOverview = wireSpeedOverview({ speed: speed.repository, usage: usage.repository, settings, outages: errorOverview.ongoing, queue: { now: () => ({ ...translationWorker.queueNow(), idleBoards: boardWatch.idle.waiting() }) }, unitOfWork, clock });
  const dataOverview = wireDataOverview({ storage, speed: speed.repository, boards: boardWatch.idle, backups: () => (real.dataDir ? backupFolderSize(real.dataDir) : null), unitOfWork, clock });
  const attention = wireAttention({ speed: speedOverview.overview, errorOverview: errorOverview.overview, usage: usage.api.overview, boards: boardWatch.idle, backupStatus: () => periodicBackup?.status() ?? null, notifier, baseUrl: addresses.local(), settings, errors: errors.api.reporter, clock, log });
  return {
    identity: wiredIdentity.api,
    ...push,
    ...(periodicBackup ? { periodicBackup } : {}),
    networkMode,
    addresses,
    invites: wiredIdentity.invites,
    inviteSignup: wiredIdentity.inviteSignup,
    members: wiredIdentity.members,
    aiSettings: aiSecrets.api,
    accountAiKey: aiSecrets.account,
    // 088: cổng Jira thật (fetch, serverInfo không xác thực); địa chỉ Jira ở SettingStore.
    todo: wireTodo({ storage, unitOfWork, clock, log }),
    slackCatchup,
    catchupMemos: slackCatchup.memoRuns,
    worklogAssistant: worklog.api,
    // 206: chỉ nhánh thật có bộ hẹn giờ.
    worklogAutoLog: new AutoLogLoop({ run: worklog.autoLog, log, errors: errors.api.reporter, ...(real.autoLogSchedule ? { schedule: real.autoLogSchedule } : {}) }),
    whatsNew: { ...whatsNew.api, batchDir: whatsNewBatchDir },
    messages: wireMessages({ storage, unitOfWork, clock, signals: pushHub, accounts: wiredIdentity.accounts, readAccess: wiredIdentity.api.readAccess }),
    usage: { ...usage.api, boardOpened: boardWatch.opened },
    errors: errors.api,
    errorOverview,
    speedOverview,
    dataOverview,
    attention,
    speed: { around: speed.around, ...measure },
    aiCredentials: aiSecrets.credentials,
    userAiCredentials: aiSecrets.userCredentials,
    secrets,
    buildInfo: () => buildInfo,
    translationEngines,
    github: ghGateway,
    notifier,
    clock,
    settings,
    storage,
    queries: buildQueries({
      tracking: trackingRepository, jobs, unitOfWork, environmentChecks, pollRecords, engineRuns, clock,
      configuredProjects,
      pause: pauseStore, retryMaxAttempts: config.translationQueue.maxAttempts, pollIntervalMin: config.pollIntervalMin, ghHost, claudeCliConfigPath: config.claudeCliConfig, logFile: real.logFile ?? null, configFile: real.configFile ?? null, buildInfo: () => buildInfo, pushMetrics: () => pushMetricsOf(push), aiProvider: () => aiSecrets.provider.read(), backupStatus: () => periodicBackup?.status() ?? null,
      accountNames: translatorAccountNamesOf(wiredIdentity.accounts), audience: projectRemoval.audience, seen: projectRemoval.seen,
    }),
    readState,
    queue,
    environmentChecks,
    inspectProject: async (url, scope) => {
      const startedAt = clock.now().getTime();
      let result: InspectProjectResult;
      try {
        result = await inspectUseCase.run(url, scope);
      } catch (e) {
        log("[projects] INSPECT FAIL reason=internal");
        throw e;
      }
      log(formatInspectLine(result, clock.now().getTime() - startedAt));
      return result;
    },
    addProject: (input, adder) => {
      let result: AddProjectResult;
      try {
        result = addProjectUseCase.run(input, adder); // đã commit
      } catch (e) {
        log("[projects] ADD FAIL reason=internal");
        throw e;
      }
      log(formatAddLine(result, adder.userId));
      if (result.kind === "added") scheduler.wake();
      return result;
    },
    memberProjectOwners: memberProjectOwnersDeps(memberProjectOwners, log),
    selfGrantProject: selfGrant.selfGrantProject,
    setProjectRestricted: selfGrant.setProjectRestricted,
    setBoardScan: wireBoardScan({ tracking: trackingRepository, jobs, unitOfWork, bus, clock, onResumed: () => scheduler.wake(), log }),
    contentCleanup: contentCleanup.api,
    contentCleanupLoop,
    removeProject: (seq, remover) => {
      const result = projectRemoval.removeProject(seq, remover); // đã commit
      if (result.kind === "removed" && result.kept > 0) translationWorker.nudge(); // 018: gỡ board tạm dừng có thể vừa thả job
      return result;
    },
    previewProjectRemoval: projectRemoval.previewProjectRemoval,
    advanceProjectsSeen: projectRemoval.advanceProjectsSeen,
    inspectCloseRule: closeRule.inspectCloseRule,
    changeCloseRule: closeRule.changeCloseRule,
    selectViewingProject: (viewer, seq, scope) => selectViewingProjectUseCase.select(viewer, seq, scope),
    saveClaimableStatuses: (viewer, seq, statuses, scope) => saveClaimableStatusesUseCase.save(viewer, seq, statuses, scope),
    saveBacklogFilter: (viewer, seq, filter, scope) => saveBacklogFilterUseCase.save(viewer, seq, filter, scope),
    checkEnvironment: signalAfter(createLoggedEnvironmentCheck({ run: () => waitedCall(speed.calls, "ai", "translator", () => environmentChecks.run()), log }), pushHub, SIGNAL_ENVIRONMENT_CHECKED),
    translateNow: (issueId, options) => {
      const result = translateNowUseCase.run(issueId, options); // đã commit
      if (result.kind === "queued" && result.count > 0) translationWorker.nudge();
      return result;
    },
    openIssueByUrl: async (url, scope) => {
      let result: OpenIssueResult;
      try {
        result = await openIssueUseCase.open(url, scope); // đã commit
      } catch (e) {
        log("[open-issue] FAIL reason=internal");
        throw e;
      }
      log(formatOpenIssueLine(result));
      if (result.kind === "opened" && result.events > 0) translationWorker.nudge();
      return result;
    },
    loadIssue: async (issueId, scope) => {
      let result: LoadIssueResult;
      try {
        result = await openIssueUseCase.load(issueId, scope); // đã commit
      } catch (e) {
        log("[load-issue] FAIL reason=internal");
        throw e;
      }
      log(formatLoadIssueLine(result));
      if (result.kind === "opened" && result.events > 0) translationWorker.nudge();
      return result;
    },
    scheduler,
    pollCycle: recordedPollCycle,
    translationWorker,
    toastDispatcher,
  };
}

/** Adapter Slack thật (170, ADR-0070): chỉ đọc, `fetch` của Node tới host API cố định. Lệnh `slack-check`, `slack-memo-trial` và (174) Kết nối Slack dùng. */
export function buildRealSlackGateway(): SlackGateway {
  return new HttpSlackGateway();
}

/** Hạn một lần gọi AI của Slack Catchup (171): một phần tối đa `DEFAULT_CHUNK_CHARS` ký tự tin nhắn. */
export const CATCHUP_AI_TIMEOUT_MS = 180_000;
/** Tuỳ chọn provider `anthropic-api` của Slack Catchup (171, ADR-0071): trần output mặc định của provider (16.384 token). */
export const CATCHUP_AI_PROVIDER_OPTIONS: AnthropicApiProviderOptions = { defaultTimeoutMs: CATCHUP_AI_TIMEOUT_MS, maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS };

/** Credential mà adapter AI của Slack Catchup dùng: của app (172, lệnh chấm thử) hoặc theo người dùng (176). Đọc lại mỗi lần gọi. */
export type CatchupCredential = { readonly ok: true; readonly credential: ResolvedAiCredential; readonly keySource?: AiKeySource } | { readonly ok: false; readonly reason: CatchupCredentialReason };

export interface CatchupAiWiring {
  credential: () => CatchupCredential;
  /** Dấu vân gateway admin đã xác nhận (173 lưu; 172 nhận từ người chạy lệnh); `null` = chưa xác nhận. Đọc lại mỗi lần gọi. */
  confirmedGateway: () => string | null;
  provider: AiProvider;
  timeoutMs?: number;
  /** Đo lần gọi (222); lệnh CLI không đo. */
  calls?: ExternalCalls;
}

/**
 * Adapter `CatchupAi` (171, ADR-0071): mỗi lần gọi giải credential, so dấu vân base URL của CHÍNH credential đó với dấu vân đã xác nhận
 * (`gatewayLockVerdict`), lệch hay chưa xác nhận thì trả lý do và không gọi provider; khớp thì một lần `provider.call` bằng đúng
 * credential đó. Không đường dự phòng, không retry, không log: token và nội dung chỉ đi vào provider. (176) Trả kèm số token và số giây
 * gateway bảo chờ; chạy song song và gọi lại là việc của `MemoAiCalls`, mỗi request vẫn qua đủ các bước trên.
 */
export function catchupAiOf(w: CatchupAiWiring): CatchupAi {
  return {
    call: async (request, options) => {
      let keySource: AiKeySource | undefined;
      try {
        // Giải credential đúng MỘT lần; dấu vân tính từ chính credential sẽ dùng để gọi (không có khoảng hở giữa kiểm và dùng).
        const r = w.credential();
        if (!r.ok) return { ok: false, reason: r.reason };
        keySource = r.keySource;
        const { token, baseUrl, model, authHeader } = r.credential;
        const lock = gatewayLockVerdict(w.confirmedGateway(), baseUrlFingerprint(baseUrl));
        if (!lock.ok) return { ok: false, reason: lock.reason };
        const result = await measuredAiCall(w.calls, "slack-catchup", r.keySource, () =>
          w.provider.call(
            { systemPrompt: request.systemPrompt, content: request.content, outputSchema: request.outputSchema, timeoutMs: w.timeoutMs ?? CATCHUP_AI_TIMEOUT_MS, credential: { token, baseUrl, model, authHeader } },
            options.signal ? { signal: options.signal } : {},
          ),
        );
        const usage = result.usage && { inputTokens: result.usage.inputTokens ?? null, outputTokens: result.usage.outputTokens };
        return { ok: true, output: result.output, model: result.model, ...(usage ? { usage } : {}) };
      } catch (error) {
        const retryAfterSec = error instanceof AiCallFailure ? error.retryAfterSec : null;
        return { ok: false, reason: catchupAiReasonOf(error), ...(keySource ? { keySource } : {}), ...(retryAfterSec !== null ? { retryAfterSec } : {}) };
      }
    },
  };
}

function catchupAiReasonOf(error: unknown): CatchupAiFailureReason {
  if (!(error instanceof AiCallFailure)) return "failed";
  switch (error.reason) {
    case "process_failed":
    case "credential_unsupported":
      return "failed";
    default:
      return error.reason;
  }
}

/**
 * AI thật của Slack Catchup (171, ADR-0071): luôn `AnthropicApiProvider` qua gateway đã cấu hình, không nhận provider từ ngoài, không có
 * nhánh `claude` CLI hay đường dự phòng. `fetch` chỉ cho test (`fetch` giả). Code ngoài composition root dựng AI của tool bằng hàm này
 * (luật L19: `catchupAiOf(` chỉ gọi trong composition-root.ts).
 */
export function buildRealCatchupAi(w: Omit<CatchupAiWiring, "provider" | "timeoutMs"> & { fetch?: FetchLike }): CatchupAi {
  const provider = new AnthropicApiProvider(w.fetch ? { ...CATCHUP_AI_PROVIDER_OPTIONS, fetch: w.fetch } : CATCHUP_AI_PROVIDER_OPTIONS);
  return catchupAiOf({ credential: w.credential, confirmedGateway: w.confirmedGateway, provider, ...(w.calls ? { calls: w.calls } : {}) });
}

/** Adapter GitHub thật (`gh api graphql`, ADR-0010). Cùng một đường lắp cho `github-check` và nhánh thật của server. */
export function buildRealGitHubGateway(gh: Partial<GhCliConfig> = {}): GhCliGateway {
  return new GhCliGateway(gh);
}

export interface RealTranslatorOptions {
  /** File cấu hình Claude CLI (ADR-0003). Đọc lại mỗi lần dịch. */
  configPath: string;
  storage: Database;
  clock: Clock;
  observer?: CachingObserver;
  /** Bọc `Translator` bên trong cache (vd. đếm số lần gọi engine); không đổi hành vi nếu bỏ qua. */
  wrapInner?: (inner: Translator) => Translator;
}

/**
 * Translator thật: `CachingTranslator(ClaudeCliTranslator)` với cache SQLite (003, 003b).
 * Cùng một đường lắp cho `translate-issue` và nhánh adapter thật của server (005).
 */
export function buildRealTranslator(options: RealTranslatorOptions): Translator {
  const { configPath, storage, clock, observer, wrapInner } = options;
  const engine = new ClaudeCliTranslator(configPath);
  return new CachingTranslator({
    inner: wrapInner ? wrapInner(engine) : engine,
    cache: new SqliteTranslationCache(storage, clock),
    engineVersion: () => claudeCliEngineVersion(configPath),
    ...(observer ? { observer } : {}),
  });
}

/** Câu cố định của `not_configured` khi đang chọn `anthropic-api` mà credential của app không giải được (071, D-4); `detail` = lý do. */
export const API_CREDENTIAL_UNAVAILABLE_MESSAGE = "API (LiteLLM) chưa dùng được: credential của app chưa đặt hoặc cần nhập lại";

/**
 * (116, D-4) Câu cố định của `not_configured` khi job có luật key `requester` mà luật key chung của người yêu cầu (tính năng
 * `member-translate`) không cho key nào lúc chạy; `detail` = lý do của `resolveForUser`. Engine không được gọi.
 */
export const REQUESTER_KEY_UNAVAILABLE_MESSAGE = "API (LiteLLM) chưa dùng được cho người yêu cầu: không có key riêng hay key chung dùng được";

/** Credential của một lần chạy job theo luật key của job (116, D-4); `keySource` null = luật `requester` không cho key. */
type JobCredential =
  | { readonly ok: true; readonly credential: ResolvedAiCredential; readonly keySource: JobKeySource }
  | { readonly ok: false; readonly translator: Translator; readonly keySource: JobKeySource | null };

/**
 * (116, D-4) Giải đúng MỘT credential cho lần chạy job khi radio là `anthropic-api`: người yêu cầu null hoặc luật `app` → key của app
 * (071; không giải được → `not_configured`, nguồn `app`); luật `requester` → `resolveForUser(userId, "member-translate")` (key riêng
 * hoặc key chung; không có → `not_configured`, nguồn null). Không bao giờ rơi từ key riêng sang key app.
 */
function resolveJobCredential(requester: TranslationRequester | null, credentials: AiCredentialSource, userCredentials: UserAiCredentialSource): JobCredential {
  if (requester?.keyRule === "requester") {
    const resolved = userCredentials.resolveForUser(requester.userId, MEMBER_TRANSLATE_AI_FEATURE);
    if (!resolved.ok) return { ok: false, translator: notConfiguredTranslator(REQUESTER_KEY_UNAVAILABLE_MESSAGE, resolved.reason), keySource: null };
    return { ok: true, credential: resolved.credential, keySource: resolved.keySource };
  }
  const resolved = credentials.resolve(APP_OWNER);
  if (!resolved.ok) return { ok: false, translator: notConfiguredTranslator(API_CREDENTIAL_UNAVAILABLE_MESSAGE, resolved.reason), keySource: "app" };
  return { ok: true, credential: resolved.credential, keySource: "app" };
}

/**
 * (116, D-2) `JobKeyCheck` lúc bấm Dịch ngay (luật `requester`): radio khác `anthropic-api` → ok (CLI không kiểm key); radio API →
 * luật key chung của người yêu cầu (`member-translate`). Đọc mỗi lần, không cache, không log.
 */
export function jobKeyCheckOf(w: { provider: { read(): AiProviderId }; userCredentials: UserAiCredentialSource }): JobKeyCheck {
  return {
    check: (requester) => {
      if (w.provider.read() !== "anthropic-api") return { ok: true };
      const resolved = w.userCredentials.resolveForUser(requester.userId, MEMBER_TRANSLATE_AI_FEATURE);
      return resolved.ok ? { ok: true } : { ok: false, reason: resolved.reason };
    },
  };
}

export interface RealTranslationEnginesOptions {
  /** File cấu hình Claude CLI: phía CLI như hôm nay; phía API lấy `maxInputChars`, `timeoutSeconds` (070 D-5, 071 D-2). */
  configPath: string;
  storage: Database;
  clock: Clock;
  /** Provider AI của app (setting `ai.provider`), đọc mỗi lần `select()`. */
  provider: { read(): AiProviderId };
  /** Credential của app, giải mỗi lần `select()` khi provider là `anthropic-api` (không cache). */
  credentials: AiCredentialSource;
  /** (116) Luật key chung theo người dùng: job có luật key `requester` giải credential qua đây (`member-translate`). */
  userCredentials: UserAiCredentialSource;
  /** Chỉ test; mặc định `new AnthropicApiProvider(options)`. */
  createApiProvider?: (options: AnthropicApiProviderOptions) => AiProvider;
  /** (121) `<dataDir>/config.json`: khối `translator` đọc lại mỗi lần dịch qua API. Vắng → mặc định, không đọc file. */
  limitsFile?: string;
  /** (121) Chỉ test; mặc định đọc file UTF-8. */
  readFile?: (filePath: string) => string;
  /** (222) Đo lượt gọi AI. */
  externalCalls?: ExternalCalls;
}

/**
 * Bộ chọn engine của job dịch, nhánh thật (071, D-2). Mỗi `select()` đọc provider (và credential nếu là API), không cache gì giữa
 * hai lần chạy: đổi radio, key, model hay base URL có hiệu lực ở lần chạy kế tiếp mà không restart.
 * - `claude-cli` → `buildRealTranslator` (như trước 071).
 * - `anthropic-api`, credential không giải được → translator luôn ném `not_configured` (`detail` = lý do), không cache, không dựng
 *   provider, không rơi sang CLI (D-4).
 * - `anthropic-api`, credential ok → mỗi lần dịch đọc cấu hình CLI (lỗi → `not_configured` như CLI) rồi
 *   `CachingTranslator(AiTranslator(AnthropicApiProvider), apiEngineVersion(model của key))`; credential gán thẳng (069 D-8).
 * (116, D-4) Credential theo người yêu cầu của job (`resolveJobCredential`): luật `app`/null → key của app; luật `requester` → luật key
 * chung của người đó; `keySource` = `cli` | `app` | `user` (null khi luật `requester` không cho key).
 */
export function buildRealTranslationEngines(options: RealTranslationEnginesOptions): TranslationEngineSelector {
  const { configPath, storage, clock, provider, credentials, userCredentials } = options;
  const externalCalls = options.externalCalls ?? noExternalCalls;
  const cli = buildRealTranslator({ configPath, storage, clock, wrapInner: (inner) => measuredTranslator(inner, externalCalls) });
  const cache = new SqliteTranslationCache(storage, clock);
  const createApiProvider = options.createApiProvider ?? ((o: AnthropicApiProviderOptions) => new AnthropicApiProvider(o));
  const readFile = options.readFile ?? ((p: string) => readFileSync(p, "utf8"));
  const { limitsFile } = options;
  return {
    select: (requester) => {
      if (provider.read() !== "anthropic-api") return { provider: "claude-cli", translator: cli, keySource: "cli" };
      const resolved = resolveJobCredential(requester, credentials, userCredentials);
      if (!resolved.ok) return { provider: "anthropic-api", translator: resolved.translator, keySource: resolved.keySource };
      const credential = resolved.credential;
      return {
        provider: "anthropic-api",
        keySource: resolved.keySource,
        translator: {
          translate: async (request, translateOptions) => {
            // (121) Khối `translator` sai lúc chạy → chờ `not_configured`, không gọi gateway; thông báo chỉ nêu tên khoá.
            const limits = limitsFile === undefined ? ({ ok: true, limits: DEFAULT_TRANSLATION_API_LIMITS } as const) : readTranslationApiLimits(limitsFile, readFile);
            if (!limits.ok) throw new TranslationFailure("not_configured", `Tệp config.json sai ở khối translator: ${limits.field}`, "config_invalid", undefined, limits.field);
            const loaded = await loadCliConfig(configPath);
            if (!loaded.ok) throw new TranslationFailure("not_configured", loaded.problem, loaded.code, undefined, loaded.field);
            const wrapInner = (inner: Translator): Translator => measuredTranslator(inner, externalCalls, resolved.keySource === "user");
            return apiJobTranslator({ config: loaded.config, limits: limits.limits, credential, cache, createApiProvider, wrapInner }).translate(request, translateOptions);
          },
        },
      };
    },
  };
}

export interface FakeTranslationEnginesOptions {
  storage: Database;
  clock: Clock;
  /** Provider AI của app (setting `ai.provider` thật trên SQLite trong bộ nhớ), đọc mỗi lần `select()`. */
  provider: { read(): AiProviderId };
  /** `ResolveAiCredential` thật (khoá chủ giả), giải mỗi lần `select()` khi provider là `anthropic-api`. */
  credentials: AiCredentialSource;
  /** (116) `ResolveUserAiCredential` thật: job có luật key `requester` giải credential qua đây (`member-translate`). */
  userCredentials: UserAiCredentialSource;
  /** Engine giả dùng chung cho cả hai provider (thường `ScriptedTranslator(FakeTranslator)`): lỗi nạp/hold/outputs của harness áp cho cả hai. */
  inner: Translator;
  /** Sổ lần gọi engine (`GET /__test__/translator/engine-calls`). */
  calls: EngineCallLog;
  /** (222) Đo lượt gọi AI. */
  externalCalls?: ExternalCalls;
}

/** Phiên bản prompt của engine giả (003 AC-16): khoá cache của chế độ fake. */
const FAKE_PROMPT_VERSION = "fake/1";

/**
 * Bộ chọn engine của job dịch, nhánh fake (071, D-9): cùng luật với `buildRealTranslationEngines`, engine là `RecordingEngine`.
 * - `claude-cli` → `CachingTranslator(RecordingEngine("claude-cli", null))`, `EngineVersion` `{ "fake/1", "" }` (như trước 071).
 * - `anthropic-api`, credential không giải được → luôn `not_configured` (`detail` = lý do), không cache, không gọi engine, không ghi.
 * - `anthropic-api`, credential ok → `CachingTranslator(RecordingEngine("anthropic-api", model của key))`, `EngineVersion`
 *   `{ "fake/1", "anthropic-api:" + model }` (D-6). Một bảng cache cho cả hai: tách nhau nhờ khoá.
 * (116, D-4) Credential theo người yêu cầu của job như nhánh thật (`resolveJobCredential`): `RecordingEngine` mang model của key đã
 * chọn (key riêng `m1`, key app `app-m`…), nên `GET /__test__/translator/engine-calls` phân biệt được key đã dùng.
 */
export function buildFakeTranslationEngines(options: FakeTranslationEnginesOptions): TranslationEngineSelector {
  const { storage, clock, provider, credentials, userCredentials, inner, calls, externalCalls = noExternalCalls } = options;
  const cache = new SqliteTranslationCache(storage, clock);
  const cli = new CachingTranslator({
    inner: measuredTranslator(new RecordingEngine("claude-cli", null, inner, calls), externalCalls),
    cache,
    engineVersion: () => ({ promptVersion: FAKE_PROMPT_VERSION, configuredModel: "" }),
  });
  return {
    select: (requester) => {
      if (provider.read() !== "anthropic-api") return { provider: "claude-cli", translator: cli, keySource: "cli" };
      const resolved = resolveJobCredential(requester, credentials, userCredentials);
      if (!resolved.ok) return { provider: "anthropic-api", translator: resolved.translator, keySource: resolved.keySource };
      const model = resolved.credential.model;
      return {
        provider: "anthropic-api",
        keySource: resolved.keySource,
        translator: new CachingTranslator({
          inner: measuredTranslator(new RecordingEngine("anthropic-api", model, inner, calls), externalCalls, resolved.keySource === "user"),
          cache,
          engineVersion: () => ({ promptVersion: FAKE_PROMPT_VERSION, configuredModel: `${API_CONFIGURED_MODEL_PREFIX}${model}` }),
        }),
      };
    },
  };
}

/**
 * Translator của `anthropic-api` khi credential của lần chạy không giải được (071, D-4; 116: cả luật `requester`): luôn `not_configured`
 * với câu cố định, `detail` = lý do.
 */
function notConfiguredTranslator(message: string, reason: string): Translator {
  return {
    translate: async () => {
      throw new TranslationFailure("not_configured", message, reason);
    },
  };
}

/** Phía API của job dịch với cấu hình CLI đã đọc: cùng `AiTranslator` và tuỳ chọn provider với `translate-parity` (070). */
function apiJobTranslator(w: {
  config: CliConfig;
  limits: TranslationApiLimits;
  credential: ResolvedAiCredential;
  cache: TranslationCache;
  createApiProvider: (options: AnthropicApiProviderOptions) => AiProvider;
  wrapInner: (inner: Translator) => Translator;
}): Translator {
  // (121) Trần output và hạn lấy từ khối `translator`; `timeoutSeconds` của cấu hình CLI không còn áp cho job API (vẫn lấy `maxInputChars`).
  const provider = w.createApiProvider({ defaultTimeoutMs: w.limits.timeoutSeconds * 1000, maxOutputTokens: w.limits.maxOutputTokens });
  return new CachingTranslator({
    inner: w.wrapInner(new AiTranslator({ provider, maxInputChars: w.config.maxInputChars, credential: w.credential })),
    cache: w.cache,
    engineVersion: () => apiEngineVersion(w.credential.model),
  });
}

export interface RealTranslationRuntimeOptions {
  /** Thư mục dữ liệu app (đã resolve); DB nằm ở `<dataDir>/app.db`. */
  dataDir: string;
  configPath: string;
  observer?: CachingObserver;
  wrapInner?: (inner: Translator) => Translator;
}

export interface RealTranslationRuntime {
  translator: Translator;
  /** Người gọi đóng khi xong. */
  storage: Database;
}

/**
 * Storage thật + translator thật cho CLI (`translate-issue`), cùng đồng hồ hệ thống.
 * Lỗi mở DB ném `StorageError`; lỗi sau khi đã mở thì DB được đóng trước khi ném lại.
 */
export function openRealTranslationRuntime(options: RealTranslationRuntimeOptions): RealTranslationRuntime {
  const { dataDir, ...rest } = options;
  const storage = openAppStorage({ path: path.join(dataDir, "app.db") });
  try {
    return { storage, translator: buildRealTranslator({ ...rest, storage, clock: systemClock }) };
  } catch (e) {
    storage.close();
    throw e;
  }
}

/** `translate-parity` cần bảng Kho bí mật AI (migration 0019). */
export const PARITY_MIN_SCHEMA_VERSION = 19;

export interface TranslateParityRuntimeOptions {
  /** Chỉ cho test: thay `FileMasterKeyStore(<dataDir>/secrets)`. Luôn được bọc chỉ đọc. */
  masterKeys?: MasterKeyStore;
  /** Chỉ cho test: số migration của code. */
  latestMigration?: number;
}

/** Khoá chủ chỉ đọc: `translate-parity` không bao giờ tạo hay dời khoá (070 D-4, AC-13). */
function readOnlyMasterKeys(inner: MasterKeyStore): MasterKeyStore {
  return {
    read: () => inner.read(),
    ensure: () => {
      throw new MasterKeyStoreError("read_only");
    },
  };
}

/**
 * Runtime của `translate-parity` (070, D-4): mở `<dataDir>/app.db` có sẵn **chỉ đọc**, không migrate, schema ≥ 19; đọc
 * credential chủ key `app` qua `ResolveAiCredential` (mỗi lần gọi, không cache, không log); khoá chủ chỉ đọc. Không ghi gì vào DB.
 */
export function openTranslateParityRuntime(dataDir: string, options: TranslateParityRuntimeOptions = {}): ParityOpenResult {
  let storage: Database;
  try {
    storage = openExistingDatabase(path.join(dataDir, "app.db"), {
      minSchemaVersion: PARITY_MIN_SCHEMA_VERSION,
      readOnly: true,
      ...(options.latestMigration !== undefined ? { latestMigration: options.latestMigration } : {}),
    });
  } catch (e) {
    if (e instanceof ExistingDatabaseError) return { ok: false, reason: e.code };
    if (e instanceof StorageError) return { ok: false, reason: "open_failed", ...(e.sqliteCode !== undefined ? { sqliteCode: e.sqliteCode } : {}) };
    throw e;
  }
  const masterKeys = readOnlyMasterKeys(options.masterKeys ?? new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock));
  const credentials = new ResolveAiCredential({ repository: new SqliteAiSecretRepository(storage), cipher: new AesGcmSecretCipher(masterKeys), clock: systemClock, log: () => {} });
  return {
    ok: true,
    runtime: {
      resolveAppCredential: () => credentials.resolve(APP_OWNER),
      close: () => storage.close(),
    },
  };
}

/**
 * Tuỳ chọn của `AnthropicApiProvider` dùng chung cho `translate-parity` (070 D-5) và job dịch (071 D-2): timeout = `timeoutSeconds`
 * của cấu hình CLI, `max_tokens` = tham số hoặc mặc định của provider (16 384); `fetch` chỉ khi được truyền.
 */
export function apiProviderOptions(input: { config: CliConfig; fetch?: FetchLike; maxOutputTokens?: number }): AnthropicApiProviderOptions & { defaultTimeoutMs: number; maxOutputTokens: number } {
  return { ...(input.fetch ? { fetch: input.fetch } : {}), defaultTimeoutMs: input.config.timeoutSeconds * 1000, maxOutputTokens: input.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS };
}

/** Tuỳ chọn của provider phía API: timeout như phía CLI, `fetch` đếm của lệnh, `--max-tokens` (070 D-5, AC-7). */
export function parityApiProviderOptions(input: Pick<ParityTranslatorsInput, "config" | "fetch" | "maxOutputTokens">): { fetch: ParityTranslatorsInput["fetch"]; defaultTimeoutMs: number; maxOutputTokens: number } {
  return { ...apiProviderOptions(input), fetch: input.fetch };
}

/**
 * Hai translator của `translate-parity` (070, D-1, D-5): cùng `AiTranslator` (prompt, chia lô theo `maxInputChars`, kiểm tra chặt),
 * **không** `CachingTranslator`. Phía CLI: `ClaudeCliProvider(config)` (cấu hình đã đọc một lần, không credential); phía API:
 * `AnthropicApiProvider` với credential của kho. Mỗi provider được bọc bởi lớp đo của lệnh.
 */
export function buildParityTranslators(input: ParityTranslatorsInput): ParityTranslators {
  const { config, credential, measure } = input;
  const api = parityApiProviderOptions(input);
  const cliProvider: AiProvider = measure("claude-cli", new ClaudeCliProvider(config));
  const apiProvider: AiProvider = measure("anthropic-api", new AnthropicApiProvider(api));
  return {
    translators: {
      "claude-cli": new AiTranslator({ provider: cliProvider, maxInputChars: config.maxInputChars }),
      "anthropic-api": new AiTranslator({ provider: apiProvider, maxInputChars: config.maxInputChars, credential }),
    },
    apiMaxOutputTokens: api.maxOutputTokens,
  };
}

/** Chỗ lắp thật cho `main.ts` của `translate-parity`. */
export function translateParityRuntime(options: TranslateParityRuntimeOptions = {}): ParityRuntimeFactory {
  return { open: (dataDir) => openTranslateParityRuntime(dataDir, options), buildTranslators: buildParityTranslators };
}

/**
 * Kiểm AI trước khi lệnh chấm thử của Slack Catchup đọc Slack (172): credential dùng được và dấu vân base URL của chính credential đó
 * khớp dấu vân người chạy đưa (`gatewayLockVerdict`, như `catchupAiOf`). Không gọi provider. Adapter vẫn kiểm lại trước mỗi lần gọi.
 */
export function catchupAiPreflight(credential: CatchupCredential, confirmedGateway: string | null): TrialAiCheck {
  if (!credential.ok) return { ok: false, reason: credential.reason };
  const lock = gatewayLockVerdict(confirmedGateway, baseUrlFingerprint(credential.credential.baseUrl));
  return lock.ok ? { ok: true } : { ok: false, reason: lock.reason };
}

export interface SlackMemoTrialRuntimeOptions extends TranslateParityRuntimeOptions {
  /** Chỉ cho test: `fetch` giả của provider AI. */
  fetch?: FetchLike;
}

/**
 * Runtime của lệnh chấm thử `slack-memo-trial` (172, ADR-0071): mở `<dataDir>/app.db` có sẵn **chỉ đọc** (không migrate, khoá chủ chỉ
 * đọc, như `translate-parity`), credential của chủ key `app` đọc lại mỗi lần gọi; AI chỉ qua `buildRealCatchupAi` (khoá gateway,
 * `AnthropicApiProvider`); Slack qua `buildRealSlackGateway`. Không ghi gì vào DB.
 */
export function openSlackMemoTrialRuntime(dataDir: string, options: SlackMemoTrialRuntimeOptions = {}): TrialOpenResult {
  let storage: Database;
  try {
    storage = openExistingDatabase(path.join(dataDir, "app.db"), {
      minSchemaVersion: PARITY_MIN_SCHEMA_VERSION,
      readOnly: true,
      ...(options.latestMigration !== undefined ? { latestMigration: options.latestMigration } : {}),
    });
  } catch (e) {
    if (e instanceof ExistingDatabaseError) return { ok: false, reason: e.code };
    if (e instanceof StorageError) return { ok: false, reason: "open_failed", ...(e.sqliteCode !== undefined ? { sqliteCode: e.sqliteCode } : {}) };
    throw e;
  }
  const masterKeys = readOnlyMasterKeys(options.masterKeys ?? new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock));
  const credentials = new ResolveAiCredential({ repository: new SqliteAiSecretRepository(storage), cipher: new AesGcmSecretCipher(masterKeys), clock: systemClock, log: () => {} });
  const credential = (): CatchupCredential => credentials.resolve(APP_OWNER);
  return {
    ok: true,
    runtime: {
      checkAi: (confirmedGateway) => catchupAiPreflight(credential(), confirmedGateway),
      buildAi: (confirmedGateway) => buildRealCatchupAi({ credential, confirmedGateway: () => confirmedGateway, ...(options.fetch ? { fetch: options.fetch } : {}) }),
      close: () => storage.close(),
    },
  };
}

export function slackMemoTrialRuntime(options: SlackMemoTrialRuntimeOptions = {}): SlackMemoTrialRuntimeFactory {
  return { open: (dataDir) => openSlackMemoTrialRuntime(dataDir, options), createGateway: buildRealSlackGateway };
}
