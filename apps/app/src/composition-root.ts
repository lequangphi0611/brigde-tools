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
import { NodeSessionFiles } from "./tools/session-coach/contexts/session-reading/infrastructure/node-session-files.ts";
import { WslDistroStatus } from "./tools/session-coach/contexts/session-reading/infrastructure/wsl-distro-status.ts";
import type { DistroStatus } from "./tools/session-coach/shared/ports/distro-status.port.ts";
import type { SessionFiles } from "./tools/session-coach/shared/ports/session-files.port.ts";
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
import type { Notifier } from "./tools/translator/shared/ports/notifier.port.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";
import { DEFAULT_CLAUDE_CLI_CONFIG, loadAppConfig } from "./shared/infrastructure/app-config.ts";
import { isAbsoluteFor, resolveDataDir } from "./shared/infrastructure/data-dir.ts";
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
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createAppAddresses, LOOPBACK_MODE, type AppAddresses, type NetworkMode } from "./shared/infrastructure/network-mode.ts";
import { GhCliGateway } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import type { GhCliConfig } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-runner.ts";
import { PollScheduler } from "./tools/translator/contexts/tracking/application/poll-scheduler.ts";
import { IndexContentMentions } from "./tools/translator/contexts/tracking/application/index-content-mentions.ts";
import { SettingEngineRunRecordStore } from "./tools/translator/contexts/translation/infrastructure/setting-engine-run-record-store.ts";
import { PollRecorder } from "./tools/translator/contexts/tracking/application/poll-recorder.ts";
import { SettingPollRecordStore } from "./tools/translator/contexts/tracking/infrastructure/setting-poll-record-store.ts";
import { EnqueueOnContentChanged } from "./tools/translator/contexts/translation/application/enqueue-on-content-changed.ts";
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
import { GetJiraSetup, SetJiraBaseUrl } from "./tools/worklog-assistant/contexts/worklog/application/jira-setup.ts";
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
import { GetDraftDay, SaveDraftDay } from "./tools/worklog-assistant/contexts/worklog/application/save-draft-day.ts";
import { SendChatMessage } from "./tools/worklog-assistant/contexts/worklog/application/send-chat-message.ts";
import { LogBatchGate } from "./tools/worklog-assistant/contexts/worklog/application/log-batch-gate.ts";
import { PreviewLogBatch } from "./tools/worklog-assistant/contexts/worklog/application/preview-log-batch.ts";
import { CheckRuleTickets } from "./tools/worklog-assistant/contexts/worklog/application/check-rule-tickets.ts";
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
import type { ReviewAiProblem, ReviewRecipient, SessionReviewRuntime } from "./tools/session-coach/cli/session-review/review-runtime.ts";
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
import { formatAddLine, formatCloseRuleInspectLine, formatCloseRuleLine, formatInspectLine, formatRemoveLine, formatRestrictedLine, formatSelfGrantLine, type RevokedCounts } from "./tools/translator/contexts/tracking/application/projects-line.ts";
import { SelfGrantProject, type SelfGrantProjectResult } from "./tools/translator/contexts/tracking/application/self-grant-project.ts";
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
import { GRANTABLE_TOOLS, MEMBER_TRANSLATE_AI_FEATURE, SHARED_KEY_FEATURES, SLACK_CATCHUP_AI_FEATURE, WHATS_NEW_TOOLS, WORKLOG_AI_FEATURE } from "./server/tool-catalog.ts";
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
    worklogAssistant: { jira: FakeJiraGateway; reminder: ReminderAutoRefreshSwitch; shortDays: ShortDayTracker; ai: WorklogAiScript; logBatchGate: LogBatchGate; editExamples: EditExampleSeedDeps };
    /** Thư mục đợt "Có gì mới" giả (125, D-8): `POST /__test__/whats-new/batches` thay file rồi nạp lại catalog; `/reset` về rỗng. */
    whatsNew: WhatsNewHarness;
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
  return { api, invites, inviteSignup, members, accounts, sessions, tokens, hasher: w.hasher, throttle, signupThrottle, setUserAccess, grantProjectToAdder, revokeRemovedProject, projectAudience };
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
function buildFakeCatchupAi(w: Pick<CatchupAiWiring, "credential" | "confirmedGateway">, control: FakeCatchupAiControl): CatchupAi {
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
  log: (line: string) => void;
}): SlackCatchupDeps {
  const workspaces = new SqliteAllowedWorkspaceRepository(w.storage);
  const connections = new SqliteSlackConnectionRepository(w.storage);
  const connectionDeps: SlackConnectionDeps = { connections, workspaces, settings: w.settings, slack: w.slack, cipher: w.cipher, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log };
  const credentials = new SlackCredentials(connectionDeps);
  const now = (): number => performance.now();
  const catchupChannels = new CatchupChannels({ credentials, workspaces, slack: w.slack, clock: w.clock, wait: abortableWait, now, log: w.log });
  const memoRuns = new MemoRuns({
    channels: catchupChannels, credentials, workspaces, slack: w.slack, ai: w.ai, memos: new SqliteMemoRepository(w.storage), unitOfWork: w.unitOfWork,
    clock: w.clock, wait: abortableWait, now, signals: w.signals, classifyStorageError: classifyStorageFailure, log: w.log,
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
  /** Công tắc tự đếm ngày thiếu (092 D-3): thật luôn `true`; fake do harness. */
  autoRefresh: () => boolean;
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
  const readMyWorklogs = new ReadMyWorklogs({ credentials, gateway: w.jira, clock: w.clock, log: w.log, onDayTotals: (credential, today, days) => shortDays?.record(credential, today, days) });
  // 091: ngày nghỉ theo người (bảng worklog_day_off), cùng một repository cho đọc lịch và đánh dấu.
  const dayOffs = new SqliteDayOffRepository(w.storage);
  // 092: bản đếm ngày thiếu theo người trong bộ nhớ tiến trình + giờ nhắc (bảng worklog_reminder_time).
  const tracker = new ShortDayTracker({
    credentials, readMyWorklogs, dayOffs, clock: w.clock, signals: w.signals, log: w.log, autoRefresh: w.autoRefresh,
    ...(w.onRefreshed ? { onRefreshed: w.onRefreshed } : {}),
  });
  shortDays = tracker;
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
    setDayOff: new SetDayOff({ dayOffs, clock: w.clock }),
    readWorklogReminder: new ReadWorklogReminder({ clock: w.clock, times: reminderTimes, shortDays: tracker }),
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
    getDraftDay: new GetDraftDay({ drafts, unitOfWork: w.unitOfWork, clock: w.clock }),
    saveDraftDay: new SaveDraftDay({ drafts, rules: activeRuleSet, unitOfWork: w.unitOfWork, clock: w.clock, batchGate: logBatchGate }),
    getChat: new GetChat({ chats, unitOfWork: w.unitOfWork, clock: w.clock, ai: w.draftAi, rules: activeRuleSet }),
    startNewChat: new StartNewChat({ chats, unitOfWork: w.unitOfWork, clock: w.clock }),
    sendChatMessage: new SendChatMessage({
      drafts, chats, rules: activeRuleSet, examples: editExamples, ruleVersions: ruleSetVersions, ai: w.draftAi, worklogs: readMyWorklogs, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log, batchGate: logBatchGate,
      // 101: câu hỏi trong chat đọc Jira qua ReadMyWorklogs.range, ngày nghỉ và bộ rule đang dùng của chính người hỏi.
      answerQuestion: new AnswerQuestion({ rules: activeRuleSet, worklogs: readMyWorklogs, dayOffs, clock: w.clock }),
    }),
    // 097: xem trước đọc thêm worklog đã có qua ReadMyWorklogs.range và comment tool đã gửi để cảnh báo log trùng.
    previewLogBatch: new PreviewLogBatch({
      credentials, gateway: w.jira, myWorklogs: readMyWorklogs, logged, drafts, rules: activeRuleSet, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log,
    }),
    logDraftBatch: new LogDraftBatch({
      credentials, gateway: w.jira, drafts, logged, rules: activeRuleSet, examples: editExamples, ruleVersions: ruleSetVersions, gate: logBatchGate, shortDays: tracker, unitOfWork: w.unitOfWork, clock: w.clock, log: w.log,
    }),
    // 093b (D-1, D-4): kiểm ticket của một phiên bản bộ rule ở Worklog: phiên bản qua RuleSetVersionReader (Logging Rules không gọi Jira),
    // thông tin đăng nhập qua JiraCredentials, ticket qua cổng Jira đã chọn ở trên (thật hoặc FakeJiraGateway, Server hay Cloud theo JiraAuth).
    checkRuleTickets: new CheckRuleTickets({ ruleSets: ruleSetVersions, credentials, gateway: w.jira, unitOfWork: w.unitOfWork, log: w.log }),
    listEditExamples: new ListEditExamples({ examples: editExamples, ruleVersions: ruleSetVersions, unitOfWork: w.unitOfWork }),
    deleteEditExample: new DeleteEditExample({ examples: editExamples, unitOfWork: w.unitOfWork }),
  };
  return { api, shortDays: tracker, logBatchGate, editExampleSeeding: { rules: activeRuleSet, ruleVersions: ruleSetVersions, examples: editExamples, unitOfWork: w.unitOfWork } };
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
  w: { credentials: UserAiCredentialSource; provider: AiProvider },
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
    const result = await w.provider.call(
      { systemPrompt: request.systemPrompt, content: request.content, outputSchema: request.outputSchema, timeoutMs, credential: { token, baseUrl, model, authHeader } },
      signal ? { signal } : {},
    );
    return { ok: true, output: result.output, model: result.model, keySource };
  } catch (error) {
    const reason = draftAiReasonOf(error);
    return { ok: false, reason: keySource === "app" && SHARED_KEY_CALL_FAILURES.has(reason) ? "failed" : reason, keySource };
  }
}

/** (114 D-4) Lỗi gọi bằng key chung không do người dùng sửa được ở trang Key AI: đổi thành `failed` ("báo admin"). */
const SHARED_KEY_CALL_FAILURES: ReadonlySet<DraftAiFailureReason> = new Set<DraftAiFailureReason>(["key_rejected", "access_denied", "rate_limited"]);

/**
 * Adapter `DraftAssistantAi` (095 D-7, công thức 073; 114 luật key chung): `resolveForUser` → lý do key, hoặc một lần `provider.call` với
 * credential của key đã chọn, hạn 60 giây, signal của request (`callWithUserAiKey`). `status` = `ready` khi có key riêng hoặc key chung dùng được.
 * (115) Mọi lần giải key của Worklog Assistant dùng tính năng `WORKLOG_AI_FEATURE` của danh mục key chung.
 */
export function draftAssistantAiOf(w: { credentials: UserAiCredentialSource; provider: AiProvider }): DraftAssistantAi {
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
export function instructionReviewAiOf(w: { credentials: UserAiCredentialSource; provider: AiProvider }): InstructionReviewAi {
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
  /** Đường dẫn tuyệt đối `<dataDir>/config.json` cho `/api/onboarding` (022). */
  configFile?: string;
  /** Thông tin bản dựng (020a); bỏ trống thì đọc `build-info.json` ở gốc mã nguồn. */
  buildInfo?: BuildInfo;
  /** Hẹn giờ và chỗ trống tiêm vào cho bản sao định kỳ (156, test); mặc định `setTimeout` và `statfs`. */
  backupSchedule?: (fn: () => void, delayMs: number) => () => void;
  backupFreeBytes?: () => number;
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
        return await pollRound.run();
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
  const matched = new SqliteMatchedGitHubLogins(storage);
  return { matchedViewersOf: (loginKeys) => matched.matchedUserIdsOf(loginKeys).map(viewerIdOf) };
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
    const github = new FakeGitHub();
    const harnessBuildInfo = new HarnessBuildInfo();
    const harnessBackupStatus = new HarnessBackupStatus();
    const notifier = new RecordingNotifier();
    const clock = new ControllableClock();
    // Fake dùng SQLite thật trong bộ nhớ (ADR-0008), không đụng tới dataDir.
    const storage = openAppStorage({ path: ":memory:" });
    const trackingRepository = new SqliteTrackingRepository(storage);
    const unitOfWork = new SqliteUnitOfWork(storage);
    const bus = new InProcessEventBus();
    const pushHub = createPushHub();
    wireTranslatorSignals(bus, pushHub);
    const jobs = new SqliteTranslationJobRepository(storage);
    bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs).handle);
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
    const projects: HarnessProjects = {
      list: () => configuredProjects.list(),
      sync: (configured) => syncProjects.run(configured),
      reset: () => {
        syncProjects.run([FAKE_POLL_PROJECT]);
        // 058: project mặc định có tên "Fake Project" ngay sau reset (như board fake), không đợi chu kỳ poll.
        trackingRepository.setProjectTitle("org:fake/1", "Fake Project");
      },
    };
    const recordedPollCycle = wirePollRound({ github, repository: trackingRepository, unitOfWork, bus, clock, configuredProjects, pollRecords, signals: pushHub });
    const claudeCliProbe = new ScriptedClaudeCliProbe();
    // Kho bí mật AI dựng trước worker: bộ chọn engine fake đọc provider + credential thật (071, D-9).
    // 087: một khoá chủ giả + một cipher cho cả process; harness master-key tác động đúng instance này (mọi loại bí mật).
    const aiMasterKeys = new InMemoryMasterKeyStore();
    const secrets = secretKernelOf(aiMasterKeys);
    const aiGateway = new FakeAiGateway();
    const aiSecrets = wireAiSecrets({ storage, settings, clock, cipher: secrets.cipher, gateway: aiGateway, log: () => {} });
    const fakeJira = new FakeJiraGateway();
    const reminderSwitch = new ReminderAutoRefreshSwitch();
    // (072) Mục AI của kiểm môi trường: cùng adapter như nhánh thật, trên `FakeAiGateway` (harness đếm lần gọi).
    const environmentChecks = new EnvironmentChecks({ github, claude: claudeCliProbe, ai: aiSecrets.probe, clock });
    const scriptedTranslator = new ScriptedTranslator(new FakeTranslator());
    const engineCalls = new EngineCallLog();
    const translationEngines = buildFakeTranslationEngines({
      storage, clock, provider: aiSecrets.provider, credentials: aiSecrets.credentials, userCredentials: aiSecrets.userCredentials, inner: scriptedTranslator, calls: engineCalls,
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
    });
    const translateNowUseCase = new TranslateNow({
      reader: new TrackingIssueContentReader(trackingRepository), jobs, unitOfWork, clock, keyCheck: jobKeyCheckOf({ provider: aiSecrets.provider, userCredentials: aiSecrets.userCredentials }),
    });
    const openIssueUseCase = new LoadIssueOnDemand({ github, repository: trackingRepository, unitOfWork, publisher: bus, clock, host: FAKE_GH_HOST });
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
    wireProjectAddedGrant(bus, wiredIdentity.grantProjectToAdder);
    const projectRemoval = wireProjectRemoval({ tracking: trackingRepository, storage, unitOfWork, bus, clock, identity: wiredIdentity, log: () => {} });
    const selfGrant = wireSelfGrant({ tracking: trackingRepository, unitOfWork, bus, clock, ghHost: FAKE_GH_HOST, owners: memberProjectOwners, identity: wiredIdentity, log: () => {} });
    const closeRule = wireCloseRule({ tracking: trackingRepository, github, unitOfWork, audience: projectRemoval.audience, log: () => {}, wake: () => {} });
    const push = buildPush(pushHub, wiredIdentity.api);
    // 092 (D-3, D-11): tự đếm ngày thiếu theo công tắc harness (mặc định tắt, để số lần đọc Jira của 090/091 không đổi).
    // 095 (D-10): AI soạn nháp là `FakeAiProvider` theo kịch bản harness, qua cùng adapter key cá nhân với nhánh thật.
    // 098 (D-8): lần xem lại instruction dùng CHUNG instance đó (cùng hàng đợi, cùng `calls`/`lastModel` của `/__test__/worklog-assistant/ai`).
    const worklogAi = new WorklogAiScript();
    const worklogAiProvider = fakeDraftAiProvider(worklogAi);
    const worklog = wireWorklogAssistant({
      settings, jira: fakeJira, log: () => {}, storage, unitOfWork, clock, cipher: secrets.cipher, accounts: wiredIdentity.accounts, sessions: wiredIdentity.sessions,
      readAccess: wiredIdentity.api.readAccess,
      signals: pushHub, autoRefresh: () => reminderSwitch.autoRefresh(), onRefreshed: () => reminderSwitch.recordRefresh(),
      draftAi: draftAssistantAiOf({ credentials: aiSecrets.userCredentials, provider: worklogAiProvider }),
      instructionReviewAi: instructionReviewAiOf({ credentials: aiSecrets.userCredentials, provider: worklogAiProvider }),
    });
    const fakeSlack = new FakeSlackGateway(...FAKE_SLACK_WORKSPACES);
    const catchupAi = new FakeCatchupAiControl();
    const slackCatchup = wireSlackCatchup({
      storage, settings, unitOfWork, clock, aiSettings: aiSecrets.api.getSettings, slack: fakeSlack, cipher: secrets.cipher,
      ai: catchupMemoAiOf({ credentials: aiSecrets.catchupCredentials, settings, build: (wiring) => buildFakeCatchupAi(wiring, catchupAi) }), signals: pushHub, log: () => {},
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
      aiCredentials: aiSecrets.credentials,
      userAiCredentials: aiSecrets.userCredentials,
      secrets,
      buildInfo: () => harnessBuildInfo.get(),
      translationEngines,
      github,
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
      removeProject: projectRemoval.removeProject,
      previewProjectRemoval: projectRemoval.previewProjectRemoval,
      advanceProjectsSeen: projectRemoval.advanceProjectsSeen,
      inspectCloseRule: closeRule.inspectCloseRule,
      changeCloseRule: closeRule.changeCloseRule,
      selectViewingProject: (viewer, seq, scope) => selectViewingProjectUseCase.select(viewer, seq, scope),
      saveClaimableStatuses: (viewer, seq, statuses, scope) => saveClaimableStatusesUseCase.save(viewer, seq, statuses, scope),
      saveBacklogFilter: (viewer, seq, filter, scope) => saveBacklogFilterUseCase.save(viewer, seq, filter, scope),
      checkEnvironment: () => environmentChecks.run(),
      translateNow: (issueId, options) => translateNowUseCase.run(issueId, options),
      openIssueByUrl: (url, scope) => openIssueUseCase.open(url, scope),
      loadIssue: (issueId, scope) => openIssueUseCase.load(issueId, scope),
      harness: { storage, github, notifier, clock, pollCycle: recordedPollCycle, claudeCliProbe, projects, environmentChecks, translationWorker, scriptedTranslator, engineCalls, toastDispatcher, buildInfo: harnessBuildInfo, backupStatus: harnessBackupStatus, identity: identityHarnessDeps, push: pushHarness(pushHub), aiSecrets: aiSecretsHarness(aiMasterKeys, aiGateway), network: harnessNetwork, slackCatchup: { slack: fakeSlack, ai: catchupAi, memoRuns: slackCatchup.memoRuns, memos: new SqliteMemoRepository(storage), signals: pushHub, workspaces: new SqliteAllowedWorkspaceRepository(storage), userIdOf: (username: string) => wiredIdentity.accounts.findByUsernameKey(usernameKeyOf(username))?.id ?? null, clock }, worklogAssistant: { jira: fakeJira, reminder: reminderSwitch, shortDays: worklog.shortDays, ai: worklogAi, logBatchGate: worklog.logBatchGate, editExamples: { ...worklog.editExampleSeeding, clock, userIdOf: (username: string) => wiredIdentity.accounts.findByUsernameKey(usernameKeyOf(username))?.id ?? null } }, whatsNew: whatsNewHarness({ batchDir: whatsNewDir, catalog: whatsNew.catalog }) },
    };
  }
  if (!real) throw new Error("Nhánh adapter thật cần RealWiring (chạy startup() trước) hoặc APP_ADAPTERS=fake.");
  const { config, storage } = real;
  const clock = systemClock;
  const github = buildRealGitHubGateway(real.gh ?? {});
  const log = real.log ?? ((line: string) => console.log(line));
  const trackingRepository = new SqliteTrackingRepository(storage);
  const buildInfo = real.buildInfo ?? readBuildInfo();
  const unitOfWork = new SqliteUnitOfWork(storage);
  const bus = new InProcessEventBus();
  const pushHub = createPushHub();
  wireTranslatorSignals(bus, pushHub);
  const jobs = new SqliteTranslationJobRepository(storage);
  bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs).handle);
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
  const recordedPollCycle = wirePollRound({ github, repository: trackingRepository, unitOfWork, bus, clock, configuredProjects, pollRecords, signals: pushHub });
  const ghHost = real.ghHost ?? process.env["GH_HOST"] ?? "";
  // 067: khoá chủ là file `<dataDir>/secrets/ai-master.key` (ngoài app.db và backups/); test có thể tiêm `masterKeys`.
  // 087: một khoá chủ + một cipher cho cả process (kernel), mọi loại bí mật dùng chung; tên/vị trí file không đổi.
  const masterKeys = real.masterKeys ?? (real.dataDir ? new FileMasterKeyStore(path.join(real.dataDir, "secrets"), clock) : undefined);
  if (!masterKeys) throw new Error("Nhánh adapter thật cần RealWiring.dataDir (hoặc masterKeys) cho Kho bí mật AI.");
  const secrets = secretKernelOf(masterKeys);
  const aiSecrets = wireAiSecrets({ storage, settings, clock, log, cipher: secrets.cipher, gateway: new AnthropicApiGatewayModels(real.aiGatewayFetch ? { fetch: real.aiGatewayFetch } : {}) });
  // (072) Kiểm môi trường gồm provider AI: đang dùng API thì mỗi lần kiểm (cả lúc khởi động) gọi `GET /v1/models` một lần.
  const environmentChecks = new EnvironmentChecks({ github, claude: new ClaudeCliConfigProbe(config.claudeCliConfig), ai: aiSecrets.probe, clock });
  // 071 (D-2): engine của job dịch chọn theo provider AI của app mỗi lần chạy job.
  const limitsFile = real.configFile ?? (real.dataDir ? path.join(real.dataDir, CONFIG_FILE_NAME) : undefined);
  const translationEngines = buildRealTranslationEngines({
    configPath: config.claudeCliConfig, storage, clock, provider: aiSecrets.provider, credentials: aiSecrets.credentials, userCredentials: aiSecrets.userCredentials,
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
  const selectViewingProjectUseCase = new SelectViewingProject({ repository: trackingRepository, unitOfWork, clock });
  const saveClaimableStatusesUseCase = new SaveClaimableStatuses({ repository: trackingRepository, unitOfWork, clock });
  const saveBacklogFilterUseCase = new SaveBacklogFilter({ repository: trackingRepository, unitOfWork, clock });
  const push = buildPush(pushHub, wiredIdentity.api);
  // 156 (ADR-0062): bản sao định kỳ, chỉ nhánh thật (lifecycle start/stop). Lỗi/hết lỗi thì báo `/status` tải lại.
  const periodicBackup = real.dataDir
    ? new PeriodicBackup({
        dataDir: real.dataDir, database: new SqliteDatabaseBackup(), clock, log,
        onChange: () => pushHub.signal([TRANSLATOR_TOPICS.status]),
        ...(real.backupSchedule ? { schedule: real.backupSchedule } : {}),
        ...(real.backupFreeBytes ? { freeBytes: real.backupFreeBytes } : {}),
      })
    : undefined;
  // 173: gateway đọc từ Cài đặt AI mỗi lần, không giữ lại. 174: cổng Slack thật chỉ đọc. 176: một `AnthropicApiProvider` mỗi memo, qua khoá gateway.
  const slackCatchup = wireSlackCatchup({
    storage, settings, unitOfWork, clock, aiSettings: aiSecrets.api.getSettings, slack: buildRealSlackGateway(), cipher: secrets.cipher,
    ai: catchupMemoAiOf({ credentials: aiSecrets.catchupCredentials, settings, build: buildRealCatchupAi }), signals: pushHub, log,
  });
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
    worklogAssistant: wireWorklogAssistant({
      settings, jira: new HttpJiraGateway(), log, storage, unitOfWork, clock, cipher: secrets.cipher, accounts: wiredIdentity.accounts, sessions: wiredIdentity.sessions,
      readAccess: wiredIdentity.api.readAccess,
      // 092 (D-3): tự đếm luôn bật; chỉ đọc Jira khi có tab hỏi mà bản đếm đã cũ.
      signals: pushHub, autoRefresh: () => true,
      // 095 (D-7): một `AnthropicApiProvider` cho mọi lượt chat; key cá nhân giải mỗi lần gọi.
      draftAi: draftAssistantAiOf({ credentials: aiSecrets.userCredentials, provider: (real.createDraftAiProvider ?? ((o: AnthropicApiProviderOptions) => new AnthropicApiProvider(o)))(DRAFT_AI_PROVIDER_OPTIONS) }),
      // 098 (D-4): một `AnthropicApiProvider` riêng (90 giây, 8192 token) cho mọi lần xem lại instruction; key cá nhân giải mỗi lần gọi.
      instructionReviewAi: instructionReviewAiOf({
        credentials: aiSecrets.userCredentials,
        provider: (real.createInstructionReviewAiProvider ?? ((o: AnthropicApiProviderOptions) => new AnthropicApiProvider(o)))(INSTRUCTION_REVIEW_PROVIDER_OPTIONS),
      }),
    }).api,
    whatsNew: { ...whatsNew.api, batchDir: whatsNewBatchDir },
    aiCredentials: aiSecrets.credentials,
    userAiCredentials: aiSecrets.userCredentials,
    secrets,
    buildInfo: () => buildInfo,
    translationEngines,
    github,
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
    removeProject: projectRemoval.removeProject,
    previewProjectRemoval: projectRemoval.previewProjectRemoval,
    advanceProjectsSeen: projectRemoval.advanceProjectsSeen,
    inspectCloseRule: closeRule.inspectCloseRule,
    changeCloseRule: closeRule.changeCloseRule,
    selectViewingProject: (viewer, seq, scope) => selectViewingProjectUseCase.select(viewer, seq, scope),
    saveClaimableStatuses: (viewer, seq, statuses, scope) => saveClaimableStatusesUseCase.save(viewer, seq, statuses, scope),
    saveBacklogFilter: (viewer, seq, filter, scope) => saveBacklogFilterUseCase.save(viewer, seq, filter, scope),
    checkEnvironment: signalAfter(createLoggedEnvironmentCheck({ run: () => environmentChecks.run(), log }), pushHub, SIGNAL_ENVIRONMENT_CHECKED),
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

/** Đọc transcript Claude Code trên chính máy này (200, ADR-0080): chỉ đọc file, và hỏi trạng thái distro WSL. Lệnh `session-scan` dùng. */
export function buildRealSessionReading(): { readonly files: SessionFiles & { hasPending(): boolean }; readonly distros: DistroStatus } {
  return { files: new NodeSessionFiles(), distros: new WslDistroStatus() };
}

/** Hạn một lần gọi AI của Session Coach (203): cả hồ sơ một session, trên máy công ty model qua gateway trả lời chậm. */
export const SESSION_REVIEW_TIMEOUT_MS = 900_000;

export interface SessionReviewRuntimeOptions {
  /** Các tham số dưới đây chỉ để test; mặc định là của process và adapter thật. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly platform?: NodeJS.Platform;
  readonly homedir?: string;
  readonly masterKeys?: (dataDir: string) => MasterKeyStore;
  readonly latestMigration?: number;
  readonly defaultClaudeCliConfig?: string;
  readonly fetch?: FetchLike;
}

type RecipientParts = ReviewRecipient["parts"];
/** Mã băm ngắn: so được có đổi không, không đọc ngược được giá trị. */
const shortHash = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 8);
/** Biến môi trường quyết định Claude CLI gửi tới đâu, bằng model nào, bằng tài khoản nào. Biến khác không làm đổi nơi nhận. */
const CLOUD = /^(?:AWS_|CLOUD_ML_REGION$|ANTHROPIC_(?:VERTEX|BEDROCK|FOUNDRY)_)/i;
const USES_CLOUD = /^CLAUDE_CODE_USE_(?:BEDROCK|VERTEX|FOUNDRY|MANTLE)$/i;
const CLI_ROUTE: Readonly<Record<Exclude<keyof RecipientParts, "way">, RegExp>> = {
  model: /^ANTHROPIC_(?:\w+_)?MODEL$/i,
  account: /^(?:(?:ANTHROPIC|CLAUDE_CODE)_\w*(?:TOKEN|KEY|HEADERS|PROJECT_ID)|CLAUDE_CONFIG_DIR|AWS_(?:PROFILE|BEARER_TOKEN_BEDROCK))$/i,
  address: /^(?:(?:ANTHROPIC|CLAUDE_CODE)_\w*URL|CLAUDE_CODE_USE_(?:BEDROCK|VERTEX|FOUNDRY|MANTLE)|AWS_(?:DEFAULT_)?REGION|CLOUD_ML_REGION|ANTHROPIC_FOUNDRY_RESOURCE|(?:HTTPS?|ALL)_PROXY)$/i,
};

/** Phần định tuyến của một file cài đặt Claude Code: biến môi trường, model, lệnh lấy key. File thiếu hay hỏng thì coi như không có gì. */
function claudeSettings(text: () => string): { readonly env: Readonly<Record<string, unknown>>; readonly model: unknown; readonly helper: unknown } {
  try {
    const s = JSON.parse(text().replace(/^\uFEFF/, "")) as { env?: unknown; model?: unknown; apiKeyHelper?: unknown };
    return { env: typeof s.env === "object" && s.env !== null ? (s.env as Record<string, unknown>) : {}, model: s.model ?? null, helper: s.apiKeyHelper ?? null };
  } catch {
    return { env: {}, model: null, helper: null };
  }
}

/** Nơi nhận khi app gọi Claude CLI (ADR-0082 mục 6): cấu hình của app, biến môi trường, file `--settings`, và phần định tuyến của cài đặt người dùng. */
function cliRecipient(config: { readonly command: string; readonly args: readonly string[]; readonly env: Readonly<Record<string, string>>; readonly maxInputChars: number }, env: Readonly<Record<string, string | undefined>>, home: string): ReviewRecipient {
  const own: string[] = [];
  const flags = { "--model": null, "--settings": null } as Record<"--model" | "--settings", string | null>;
  for (let i = 0; i < config.args.length; i++) {
    const [name = "", inline] = (config.args[i] as string).split(/=(.*)/s);
    if (name !== "--model" && name !== "--settings") own.push(config.args[i] as string);
    else flags[name] = inline ?? config.args[++i] ?? null;
  }
  const given = flags["--settings"];
  const flag = claudeSettings(() => (given === null ? "{}" : given.trimStart().startsWith("{") ? given : readFileSync(given, "utf8")));
  const base = { ...env, ...config.env };
  const user = claudeSettings(() => readFileSync(path.join(base["CLAUDE_CONFIG_DIR"] || path.join(home, ".claude"), "settings.json"), "utf8"));
  const all = Object.entries({ ...base, ...user.env, ...flag.env }).filter(([k, v]) => v !== undefined && v !== "" && !(USES_CLOUD.test(k) && /^(?:0|false|no|off)$/i.test(String(v))));
  // Biến của AWS hay Google chỉ định tuyến khi Claude Code đi qua đó; máy dev hay có sẵn chúng cho việc khác.
  const cloud = all.some(([k]) => USES_CLOUD.test(k));
  const route = all.filter(([k]) => cloud || !CLOUD.test(k));
  const of = (part: keyof typeof CLI_ROUTE): ReadonlyArray<readonly [string, unknown]> => route.filter(([k]) => CLI_ROUTE[part].test(k)).map(([k, v]) => [k.toUpperCase(), v] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  // Model đang chọn trong phiên Claude Code hằng ngày của admin thì không tính, không thì mỗi lần đổi model để làm việc lại bị hỏi.
  const parts: RecipientParts = { way: shortHash(["claude-cli", config.command, own]), address: shortHash(of("address")), model: shortHash([flags["--model"], flag.model, of("model")]), account: shortHash([of("account"), flag.helper, user.helper]) };
  const gateway = cloud || route.some(([k]) => /^ANTHROPIC_(?:\w+_)?BASE_URL$/i.test(k));
  return { mark: shortHash(parts), provider: "claude-cli", gateway, parts, maxChars: config.maxInputChars };
}

/**
 * AI đang cấu hình của app cho lệnh `session-review` (203, ADR-0082): theo `ai.provider` như job dịch, đọc `app.db` chỉ đọc, không migrate. Mỗi lần gọi giải
 * lại cấu hình rồi so dấu nơi nhận với dấu admin đã đồng ý; lệch thì không gửi. Không retry, không đổi sang provider kia, không log.
 */
export function sessionReviewRuntime(options: SessionReviewRuntimeOptions = {}): SessionReviewRuntime {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  type Ready = { readonly ok: true; readonly recipient: ReviewRecipient; readonly provider: AiProvider; readonly credential?: ResolvedAiCredential };

  const resolve = async (given: string | null): Promise<Ready | { readonly ok: false; readonly reason: ReviewAiProblem }> => {
    const no = (reason: ReviewAiProblem) => ({ ok: false, reason }) as const;
    let dataDir: string;
    if (given !== null && !isAbsoluteFor(platform, given)) return no("data_dir_invalid");
    try {
      dataDir = given ?? resolveDataDir(env, platform, options.homedir ?? homedir());
    } catch {
      return no("data_dir_invalid");
    }
    let storage: Database;
    try {
      storage = openExistingDatabase(path.join(dataDir, "app.db"), { minSchemaVersion: PARITY_MIN_SCHEMA_VERSION, readOnly: true, ...(options.latestMigration === undefined ? {} : { latestMigration: options.latestMigration }) });
    } catch (e) {
      if (e instanceof ExistingDatabaseError) return no(e.code);
      if (e instanceof StorageError) return no("open_failed");
      throw e;
    }
    let credential: ResolvedAiCredential | null = null;
    try {
      if (new AiProviderSetting(new SqliteSettingStore(storage)).read() === "anthropic-api") {
        const masterKeys = readOnlyMasterKeys(options.masterKeys?.(dataDir) ?? new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock));
        const resolved = new ResolveAiCredential({ repository: new SqliteAiSecretRepository(storage), cipher: new AesGcmSecretCipher(masterKeys), clock: systemClock, log: () => {} }).resolve(APP_OWNER);
        if (!resolved.ok) return no(resolved.reason);
        credential = resolved.credential;
      }
    } finally {
      storage.close();
    }
    if (credential !== null) {
      const provider = new AnthropicApiProvider({ defaultTimeoutMs: SESSION_REVIEW_TIMEOUT_MS, maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS, ...(options.fetch === undefined ? {} : { fetch: options.fetch }) });
      const parts: RecipientParts = { way: shortHash("anthropic-api"), address: shortHash(credential.baseUrl), model: shortHash(credential.model), account: shortHash(credential.token) };
      return { ok: true, provider, credential, recipient: { mark: shortHash(parts), provider: "anthropic-api", gateway: true, parts, maxChars: null } };
    }
    const app = loadAppConfig({ dataDir, readFile: (p) => readFileSync(p, "utf8"), platform, ...(options.defaultClaudeCliConfig === undefined ? {} : { defaultClaudeCliConfig: options.defaultClaudeCliConfig }) });
    // Chưa có `config.json` thì app dùng mặc định; sai định dạng thì không đoán.
    if (!app.ok && app.error.code !== "config_missing") return no("app_config_invalid");
    const loaded = await loadCliConfig(app.ok ? app.config.claudeCliConfig : (options.defaultClaudeCliConfig ?? DEFAULT_CLAUDE_CLI_CONFIG));
    if (!loaded.ok) return no(loaded.code === "config_missing" ? "cli_config_missing" : "cli_config_invalid");
    return { ok: true, provider: new ClaudeCliProvider(loaded.config), recipient: cliRecipient(loaded.config, env, options.homedir ?? homedir()) };
  };

  return {
    recipient: async (dataDir) => {
      const r = await resolve(dataDir);
      return r.ok ? { ok: true, recipient: r.recipient } : r;
    },
    ai: (dataDir) => ({
      call: async (request, { recipient, signal }) => {
        const r = await resolve(dataDir);
        if (!r.ok) return { ok: false, reason: "not_configured" };
        if (r.recipient.mark !== recipient) return { ok: false, reason: "recipient_changed" };
        if (r.recipient.maxChars !== null && request.content.length > r.recipient.maxChars) return { ok: false, reason: "too_long" };
        try {
          const result = await r.provider.call({ ...request, timeoutMs: SESSION_REVIEW_TIMEOUT_MS, ...(r.credential === undefined ? {} : { credential: r.credential }) }, { signal });
          return { ok: true, output: result.output, inputTokens: result.usage?.inputTokens ?? null, outputTokens: result.usage?.outputTokens ?? null };
        } catch (e) {
          if (!(e instanceof AiCallFailure)) return { ok: false, reason: "failed" };
          if (e.outputLimitReached) return { ok: false, reason: "output_limit" };
          return { ok: false, reason: e.reason === "process_failed" || e.reason === "credential_unsupported" ? "failed" : e.reason };
        }
      },
    }),
  };
}

/** Hạn một lần gọi AI của Slack Catchup (171): một phần tối đa `DEFAULT_CHUNK_CHARS` ký tự tin nhắn. */
export const CATCHUP_AI_TIMEOUT_MS = 180_000;
/** Tuỳ chọn provider `anthropic-api` của Slack Catchup (171, ADR-0071): trần output mặc định của provider (16.384 token). */
export const CATCHUP_AI_PROVIDER_OPTIONS: AnthropicApiProviderOptions = { defaultTimeoutMs: CATCHUP_AI_TIMEOUT_MS, maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS };

/** Credential mà adapter AI của Slack Catchup dùng: của app (172, lệnh chấm thử) hoặc theo người dùng (176). Đọc lại mỗi lần gọi. */
export type CatchupCredential = { readonly ok: true; readonly credential: ResolvedAiCredential } | { readonly ok: false; readonly reason: CatchupCredentialReason };

export interface CatchupAiWiring {
  credential: () => CatchupCredential;
  /** Dấu vân gateway admin đã xác nhận (173 lưu; 172 nhận từ người chạy lệnh); `null` = chưa xác nhận. Đọc lại mỗi lần gọi. */
  confirmedGateway: () => string | null;
  provider: AiProvider;
  timeoutMs?: number;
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
      try {
        // Giải credential đúng MỘT lần; dấu vân tính từ chính credential sẽ dùng để gọi (không có khoảng hở giữa kiểm và dùng).
        const r = w.credential();
        if (!r.ok) return { ok: false, reason: r.reason };
        const { token, baseUrl, model, authHeader } = r.credential;
        const lock = gatewayLockVerdict(w.confirmedGateway(), baseUrlFingerprint(baseUrl));
        if (!lock.ok) return { ok: false, reason: lock.reason };
        const result = await w.provider.call(
          { systemPrompt: request.systemPrompt, content: request.content, outputSchema: request.outputSchema, timeoutMs: w.timeoutMs ?? CATCHUP_AI_TIMEOUT_MS, credential: { token, baseUrl, model, authHeader } },
          options.signal ? { signal: options.signal } : {},
        );
        const usage = result.usage && { inputTokens: result.usage.inputTokens ?? null, outputTokens: result.usage.outputTokens };
        return { ok: true, output: result.output, model: result.model, ...(usage ? { usage } : {}) };
      } catch (error) {
        const retryAfterSec = error instanceof AiCallFailure ? error.retryAfterSec : null;
        return { ok: false, reason: catchupAiReasonOf(error), ...(retryAfterSec !== null ? { retryAfterSec } : {}) };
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
  return catchupAiOf({ credential: w.credential, confirmedGateway: w.confirmedGateway, provider });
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
  const cli = buildRealTranslator({ configPath, storage, clock });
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
            return apiJobTranslator({ config: loaded.config, limits: limits.limits, credential, cache, createApiProvider }).translate(request, translateOptions);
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
  const { storage, clock, provider, credentials, userCredentials, inner, calls } = options;
  const cache = new SqliteTranslationCache(storage, clock);
  const cli = new CachingTranslator({
    inner: new RecordingEngine("claude-cli", null, inner, calls),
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
          inner: new RecordingEngine("anthropic-api", model, inner, calls),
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
}): Translator {
  // (121) Trần output và hạn lấy từ khối `translator`; `timeoutSeconds` của cấu hình CLI không còn áp cho job API (vẫn lấy `maxInputChars`).
  const provider = w.createApiProvider({ defaultTimeoutMs: w.limits.timeoutSeconds * 1000, maxOutputTokens: w.limits.maxOutputTokens });
  return new CachingTranslator({
    inner: new AiTranslator({ provider, maxInputChars: w.config.maxInputChars, credential: w.credential }),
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
