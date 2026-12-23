# 历史缺陷 → 具名守卫覆盖（生成物，勿手改）

> 生成 = `pnpm exec tsx tools/repo/bug-coverage.ts --write`；一致门 = `tests/repo/budget/bug-coverage.spec.ts`。
> 口径 = `it/test/describe` 标题里的 `BUG-<NNN+>`；标题没写 BUG 的守卫不计入——「无守卫」是候选缺口，不是「一定没测」。

## 汇总

| 指标 | 数量 |
|---|---|
| 已修卡 | 1019 |
| 有具名守卫 | 914 |
| 无具名守卫 | 105 |
| 覆盖率 | 89.7% |

## 守卫 → 事故（反查，按承接事故数倒序）

| 守卫资产 | 承接 BUG 数 | BUG |
|---|---|---|
| tests/repo/release/shipped-shape.spec.ts | 42 | 213、214、215、216、217、218、219、220、221、222、223、224、225、226、227、228、233、234、235、236、237、243、244、245、246、247、248、249、250、251、252、253、256、261、262、263、264、265、271、272、866、909 |
| tests/client/ux/company-hq.spec.ts | 40 | 308、348、384、385、390、393、398、399、403、409、410、415、446、449、453、454、482、484、533、534、540、547、565、566、567、594、595、600、601、607、619、622、628、776、812、828、829、864、1047、1048 |
| tests/client/ui/client-css.spec.ts | 28 | 386、387、398、402、403、411、412、419、440、441、487、488、516、545、551、559、560、561、587、588、590、591、611、613、614、615、632、644 |
| tests/host/delegation/compliance-guards.spec.ts | 25 | 467、476、520、523、527、529、536、674、675、680、681、688、699、700、701、802、825、826、851、937、978、979、1008、1009、1010 |
| tests/host/cultivation/cultivation-command.spec.ts | 24 | 117、139、316、326、349、351、405、480、481、497、542、629、647、648、649、650、657、658、659、662、663、676、686、826 |
| tests/host/ledger/catalog.spec.ts | 24 | 138、231、232、238、239、259、260、275、276、357、362、383、530、651、654、687、704、707、801、887、897、941、996、1037 |
| tests/client/tabs/attention-tab.spec.ts | 21 | 292、305、317、318、319、320、323、327、328、330、388、390、438、473、535、540、563、624、922、931、946 |
| tests/client/contract/workspace-text.spec.ts | 19 | 297、298、394、473、490、518、558、563、812、828、844、845、892、898、905、906、924、943、1049 |
| tests/lib/company/collaboration-inbox.spec.ts | 18 | 775、776、779、781、795、807、822、845、857、872、882、888、893、903、904、971、975、1001 |
| tests/lib/docs/prd-check.spec.ts | 18 | 152、153、157、162、164、165、166、168、172、173、176、338、420、495、506、901、902、1042 |
| tests/host/delegation/company-session-pulse.spec.ts | 17 | 433、434、435、436、437、446、456、493、524、525、526、936、980、981、982、1003、1018 |
| tests/lib/presence/presence-board.spec.ts | 17 | 103、118、145、229、230、240、241、242、257、258、372、376、390、463、623、1034、1036 |
| tests/tools/deploy-assets.spec.ts | 17 | 761、762、763、764、785、806、814、815、832、846、865、876、881、907、920、998、1060 |
| tests/host/company-node/hub-docs.spec.ts | 16 | 773、774、789、796、811、818、840、841、869、870、963、964、965、966、967、968 |
| tests/host/fs/workspace-fence-rules.spec.ts | 16 | 527、678、716、755、797、799、802、833、834、835、853、868、884、945、997、999 |
| tests/client/cultivation/cultivation-data.spec.ts | 15 | 291、298、302、306、321、322、355、400、452、662、666、711、829、962、1013 |
| tests/client/cultivation/cultivation-board.spec.ts | 14 | 291、294、302、306、307、315、334、408、553、579、591、640、662、666 |
| tests/client/wiring/attention.spec.ts | 14 | 295、299、312、319、320、325、328、331、359、388、401、432、436、557 |
| tests/host/company-node/hub-duty.spec.ts | 14 | 763、777、791、793、820、821、858、883、894、908、932、970、977、1015 |
| tests/host/fs/workspace-fence.spec.ts | 14 | 429、459、527、672、695、696、697、698、716、755、756、797、798、826 |
| tests/lib/docs/requirements-check.spec.ts | 14 | 160、169、338、370、382、420、491、492、504、505、543、900、939、942 |
| tests/host/hub/hub-server.spec.ts | 13 | 765、767、768、769、770、771、772、804、805、821、855、917、969 |
| tests/host/commands/deliverables-command.spec.ts | 11 | 058、465、477、552、654、656、677、781、782、794、826 |
| tests/host/commands/req-command.spec.ts | 11 | 057、058、060、343、374、420、513、543、661、685、930 |
| tests/checks/ci-security-gates-round2.test.ts | 10 | 878、879、890、891、992、993、994、1057、1058、1059 |
| tests/client/contract/attention-history.spec.ts | 10 | 292、304、323、332、450、458、473、540、621、624 |
| tests/client/cultivation/cultivation-compose-context.spec.ts | 10 | 350、396、397、468、485、490、541、562、958、959 |
| tests/client/startup/strategy-panel.spec.ts | 10 | 297、301、394、419、439、451、564、582、628、1052 |
| tests/client/ux/company-resources.spec.ts | 10 | 411、416、489、522、546、548、627、987、1011、1044 |
| tests/client/wiring/attention-source.spec.ts | 10 | 404、438、450、455、535、563、621、812、938、1046 |
| tests/host/company-node/collaboration-inbox-store.spec.ts | 10 | 777、778、793、807、810、819、822、974、975、1016 |
| tests/host/hub/hub-store.spec.ts | 10 | 764、770、771、804、820、842、855、871、969、1014 |
| tests/repo/structure/dev-entry-guards.spec.ts | 10 | 283、284、285、287、289、531、537、538、539、580 |
| tests/checks/fix-evidence.test.ts | 9 | 177、178、181、182、867、873、925、995、1055 |
| tests/host/commands/prd-gate.spec.ts | 9 | 421、467、494、528、543、702、703、714、801 |
| tests/host/ledger/presented-domain.spec.ts | 9 | 346、457、466、477、478、479、576、652、1032 |
| tests/checks/gates-negative.test.ts | 8 | 816、831、849、867、910、923、1053、1056 |
| tests/client/tabs/deliverables-tab-states.spec.ts | 8 | 298、310、395、398、412、418、447、517 |
| tests/client/ux/company-hub-tabs.spec.ts | 8 | 387、403、583、585、596、603、622、863 |
| tests/host/commands/delivery-command.spec.ts | 8 | 373、375、380、421、512、660、685、930 |
| tests/tools/content-contract.spec.ts | 8 | 265、266、267、268、269、270、273、274 |
| tests/client/cultivation/cultivation-context-data.spec.ts | 7 | 366、468、485、684、863、913、957 |
| tests/client/tabs/company-panels.spec.ts | 7 | 027、277、278、336、354、358、401 |
| tests/client/ux/inline-coaching-overlay.spec.ts | 7 | 628、670、673、691、692、829、1048 |
| tests/client/ux/signoff-card.spec.ts | 7 | 389、392、401、419、516、626、985 |
| tests/host/cultivation/cultivation-context.spec.ts | 7 | 405、498、499、949、950、952、1007 |
| tests/host/cultivation/revoke-journal.spec.ts | 7 | 033、800、886、919、947、948、951 |
| tests/host/index/host-loader-composition.spec.ts | 7 | 444、466、471、474、508、509、706 |
| tests/host/run-bundle/bootstrap.spec.ts | 7 | 128、143、507、918、991、1028、1072 |
| tests/host/run-bundle/bundle-manifest.spec.ts | 7 | 148、255、256、279、1025、1026、1063 |
| tests/host/workspace/session-company-root.spec.ts | 7 | 509、689、694、706、826、837、885 |
| tests/repo/docs/live-pointer-paths.spec.ts | 7 | 187、188、189、190、194、195、205 |
| tests/client/cultivation/cultivation-board-actions.spec.ts | 6 | 397、400、404、413、629、1012 |
| tests/client/cultivation/cultivation-copy.spec.ts | 6 | 335、340、391、405、579、639 |
| tests/client/startup/startup-handlers.spec.ts | 6 | 297、314、394、451、864、1051 |
| tests/client/ui/brand.spec.ts | 6 | 341、368、394、472、592、608 |
| tests/client/ux/company-triggers-shortcuts.spec.ts | 6 | 399、414、486、556、602、618 |
| tests/host/commands/prd-command.spec.ts | 6 | 057、058、060、134、338、685 |
| tests/host/commands/settings-command.spec.ts | 6 | 121、133、338、511、677、1051 |
| tests/host/company-node/hub-pulse-sync.spec.ts | 6 | 783、784、786、787、790、862 |
| tests/host/contract/dsh-producer-consumer-contract.spec.ts | 6 | 432、433、436、526、533、540 |
| tests/host/delegation/subagent-retry.spec.ts | 6 | 045、053、344、501、715、1020 |
| tests/host/ledger/governance-export.spec.ts | 6 | 114、147、377、827、1029、1092 |
| tests/host/run-bundle/lease.spec.ts | 6 | 124、254、345、653、760、1000 |
| tests/lib/delegation/delegation-tree.spec.ts | 6 | 555、584、598、621、984、1039 |
| tests/tools/company-static-audit.spec.ts | 6 | 340、867、926、927、928、929 |
| tests/client/cultivation/cultivation-actions.spec.ts | 5 | 629、691、956、960、961 |
| tests/client/tabs/company-tab-registration.spec.ts | 5 | 460、464、483、605、637 |
| tests/client/tabs/dag-panel.spec.ts | 5 | 337、395、397、418、585 |
| tests/client/ui/team-tool-card.spec.ts | 5 | 329、333、515、617、1050 |
| tests/client/ux/ambient-chrome.spec.ts | 5 | 393、398、400、404、550 |
| tests/client/wiring/instance-guard.spec.ts | 5 | 364、397、403、551、989 |
| tests/host/cultivation/cultivation-regressions.spec.ts | 5 | 708、709、710、711、712 |
| tests/host/fs/safe-file.spec.ts | 5 | 664、666、836、945、964 |
| tests/presets/presets.spec.ts | 5 | 021、055、430、442、521 |
| tests/repo/budget/asset-lanes.spec.ts | 5 | 186、192、200、831、867 |
| tests/repo/security/tracked-secrets.spec.ts | 5 | 013、816、848、874、1002 |
| tests/tools/deliverables-audit.spec.ts | 5 | 008、019、028、286、422 |
| tests/checks/deploy-scripts.test.ts | 4 | 806、830、847、865 |
| tests/checks/pre-push-surfaces.test.ts | 4 | 199、201、406、407 |
| tests/client/contract/catalog-contract.spec.ts | 4 | 324、568、986、1044 |
| tests/client/startup/command-scope-hint.spec.ts | 4 | 290、293、393、400 |
| tests/client/ux/company-guide.spec.ts | 4 | 593、618、644、666 |
| tests/client/ux/contextual-actions.spec.ts | 4 | 393、469、541、863 |
| tests/client/ux/delegation-invariants.spec.ts | 4 | 583、584、585、621 |
| tests/client/wiring/attention-observers.spec.ts | 4 | 299、312、331、597 |
| tests/client/wiring/company-context-wiring.spec.ts | 4 | 366、393、461、482 |
| tests/client/wiring/sidebar-tree-keyboard.spec.ts | 4 | 570、606、614、620 |
| tests/host/commands/command-language.spec.ts | 4 | 338、510、514、576 |
| tests/host/company-node/duty-shell.spec.ts | 4 | 823、916、933、973 |
| tests/host/company-node/provider.spec.ts | 4 | 820、861、921、976 |
| tests/host/cultivation/cultivation-command-edges.spec.ts | 4 | 934、935、953、954 |
| tests/host/delegation/duty-tool-guard.spec.ts | 4 | 756、808、854、984 |
| tests/host/prompt/delegation-contracts.spec.ts | 4 | 072、077、079、470 |
| tests/host/prompt/handbook.spec.ts | 4 | 047、342、470、683 |
| tests/host/run-bundle/runtime-guard.spec.ts | 4 | 477、529、854、1027 |
| tests/host/workspace/workspace-doors.spec.ts | 4 | 369、462、475、1022 |
| tests/lib/accounting/signoff.spec.ts | 4 | 367、626、998、1004 |
| tests/lib/company/duty-owner-answer.spec.ts | 4 | 823、838、972、1043 |
| tests/lib/cultivation/cultivation-record-time.spec.ts | 4 | 300、302、335、955 |
| tests/lib/docs/markdown-shape.property.spec.ts | 4 | 152、181、380、503 |
| tests/presets/network-channel.spec.ts | 4 | 425、426、427、428 |
| tests/repo/release/docs-only.spec.ts | 4 | 280、281、282、866 |
| tests/tools/browser-audit.spec.ts | 4 | 631、638、655、666 |
| tests/tools/quality-loop.spec.ts | 4 | 056、059、682、705 |
| tests/tools/team.spec.ts | 4 | 830、865、877、1128 |
| tests/client/company-client-composition.spec.ts | 3 | 341、544、844 |
| tests/client/company-ui-journeys.spec.ts | 3 | 562、564、573 |
| tests/client/cultivation/cultivation-context-picker.spec.ts | 3 | 366、396、400 |
| tests/client/cultivation/cultivation-context.spec.ts | 3 | 405、415、500 |
| tests/client/tabs/company-tabs-body.spec.ts | 3 | 390、582、602 |
| tests/client/tabs/panel-frame.spec.ts | 3 | 391、398、403 |
| tests/client/ux/company-turn-tail.spec.ts | 3 | 399、417、599 |
| tests/client/ux/huddle-ribbon.spec.ts | 3 | 583、587、598 |
| tests/client/ux/session-chrome.spec.ts | 3 | 445、581、863 |
| tests/client/ux/subagent-chat-title.spec.ts | 3 | 636、668、679 |
| tests/client/wiring/member-navigation.spec.ts | 3 | 464、602、621 |
| tests/client/wiring/session-archive-fallback.spec.ts | 3 | 573、620、690 |
| tests/host/commands/signoff-file.spec.ts | 3 | 780、817、843 |
| tests/host/commands/signoff-language.spec.ts | 3 | 367、389、514 |
| tests/host/commands/signoff-tool-coverage.spec.ts | 3 | 1005、1006、1096 |
| tests/host/company-node/owner-answer-relay.spec.ts | 3 | 788、807、823 |
| tests/host/cultivation/interface-card-and-seat-gate.spec.ts | 3 | 779、792、1019 |
| tests/host/delegation/seat.spec.ts | 3 | 079、470、984 |
| tests/host/delegation/workflow-runs.spec.ts | 3 | 126、983、1021 |
| tests/host/run-bundle/write-gate.spec.ts | 3 | 144、149、405 |
| tests/host/startup/startup-prompt.spec.ts | 3 | 119、470、532 |
| tests/lib/accounting/ledger.spec.ts | 3 | 204、311、356 |
| tests/lib/docs/delivery-check.spec.ts | 3 | 914、915、1035 |
| tests/lib/shared/text-and-status.spec.ts | 3 | 361、390、1040 |
| tests/presets/delegation-model.spec.ts | 3 | 047、049、051 |
| tests/repo/structure/built-path-literals.spec.ts | 3 | 185、197、198 |
| tests/session/session-diagnose.spec.ts | 3 | 030、352、423 |
| tests/tools/converge-rules.spec.ts | 3 | 014、016、020 |
| tests/tools/deliverables-catalog-tools.spec.ts | 3 | 347、356、362 |
| tests/tools/seed-session.spec.ts | 3 | 630、635、641 |
| tests/tools/team-migration.spec.ts | 3 | 866、944、1061 |
| tests/client/company-client-lifecycle-and-surface.spec.ts | 2 | 610、612 |
| tests/client/contract/attention-parity.property.spec.ts | 2 | 304、388 |
| tests/client/contract/company-data-lifecycle.spec.ts | 2 | 582、624 |
| tests/client/contract/scoped-store.spec.ts | 2 | 451、990 |
| tests/client/i18n/locales.spec.ts | 2 | 391、447 |
| tests/client/tabs/ledger-tab.spec.ts | 2 | 303、311 |
| tests/client/ui/role-badge.spec.ts | 2 | 445、581 |
| tests/client/ui/settings-narrow-layout.spec.ts | 2 | 571、586 |
| tests/client/ux/board-decision-card.spec.ts | 2 | 604、625 |
| tests/client/ux/company-user-text.spec.ts | 2 | 417、448 |
| tests/client/ux/cultivation-selection-action.spec.ts | 2 | 669、693 |
| tests/client/ux/register-s2-ux.spec.ts | 2 | 549、593 |
| tests/client/wiring/company-session-adapters.spec.ts | 2 | 601、899 |
| tests/client/wiring/company-slot-register.spec.ts | 2 | 439、483 |
| tests/client/wiring/dock-tab-strip-in-view.spec.ts | 2 | 569、589 |
| tests/client/wiring/error-relay.spec.ts | 2 | 401、988 |
| tests/client/wiring/error-ring.spec.ts | 2 | 363、401 |
| tests/client/wiring/new-session-focus-return.spec.ts | 2 | 572、606 |
| tests/host/company-node/duty-sessions.spec.ts | 2 | 973、977 |
| tests/host/company-node/duty-tools.spec.ts | 2 | 808、1080 |
| tests/host/contract/file-shape-agreement.spec.ts | 2 | 156、170 |
| tests/host/contract/tool-pipeline-testkit.spec.ts | 2 | 688、715 |
| tests/host/cultivation/cultivation-maintenance.spec.ts | 2 | 378、379 |
| tests/host/delegation/no-progress-gate.spec.ts | 2 | 756、1017 |
| tests/host/fs/safe-file-edges.spec.ts | 2 | 1023、1024 |
| tests/host/index/apply-lifecycle.spec.ts | 2 | 803、809 |
| tests/host/ledger/catalog-secondary-guards.spec.ts | 2 | 1030、1031 |
| tests/host/startup/startup-watch.spec.ts | 2 | 532、912 |
| tests/host/workspace/company-disk-independence.spec.ts | 2 | 757、859 |
| tests/lib/company/shared-doc-paths.spec.ts | 2 | 839、1033 |
| tests/lib/cultivation/cultivation.spec.ts | 2 | 309、629 |
| tests/lib/docs/yaml-scalar.spec.ts | 2 | 368、1041 |
| tests/lib/presence/board.spec.ts | 2 | 027、277 |
| tests/presets/delegation-composition.spec.ts | 2 | 051、813 |
| tests/presets/tool-surface-consistency.spec.ts | 2 | 496、520 |
| tests/repo/budget/vitest-coverage-thresholds.spec.ts | 2 | 184、193 |
| tests/repo/docs/live-declarations.spec.ts | 2 | 209、211 |
| tests/repo/docs/typecheck-coverage-claim.spec.ts | 2 | 191、196 |
| tests/repo/pack/pack-engines.spec.ts | 2 | 577、578 |
| tests/repo/security/tracked-token.spec.ts | 2 | 013、848 |
| tests/repo/structure/src-layering.spec.ts | 2 | 867、1054 |
| tests/tools/authorship.spec.ts | 2 | 018、422 |
| tests/tools/dev-command.spec.ts | 2 | 271、272 |
| tests/tools/docker-verify.spec.ts | 2 | 880、911 |
| tests/tools/kb-seeds.spec.ts | 2 | 054、268 |
| tests/tools/verifier-calibration.spec.ts | 2 | 850、896 |
| tests/checks/audit-scripts.test.ts | 1 | 422 |
| tests/checks/company-root-carriers.test.ts | 1 | 867 |
| tests/checks/dev-instance-and-probe.test.ts | 1 | 575 |
| tests/client/contract/company-stream.spec.ts | 1 | 365 |
| tests/client/preset-picker/curated-preset-picker.spec.ts | 1 | 829 |
| tests/client/tabs/attention-tab-edge-paths.spec.ts | 1 | 1045 |
| tests/client/ui/delegation-card.spec.ts | 1 | 616 |
| tests/client/ui/styles-contrast.spec.ts | 1 | 609 |
| tests/client/ux/register-s1-ux.spec.ts | 1 | 554 |
| tests/client/wiring/title-state.spec.ts | 1 | 518 |
| tests/client/wiring/viewer-seats.spec.ts | 1 | 828 |
| tests/content/doc-examples-contract.spec.ts | 1 | 519 |
| tests/evidence/surface-matrix.spec.ts | 1 | 052 |
| tests/host/commands/blocked-text.spec.ts | 1 | 326 |
| tests/host/company-node/consult-http-route.spec.ts | 1 | 824 |
| tests/host/company-node/duty-agent.spec.ts | 1 | 856 |
| tests/host/company-node/duty-host.spec.ts | 1 | 809 |
| tests/host/contract/cultivation-skill-loader.spec.ts | 1 | 709 |
| tests/host/contract/structure-agreement.spec.ts | 1 | 181 |
| tests/host/cultivation/fs-record-sandbox.spec.ts | 1 | 852 |
| tests/host/cultivation/method-migration.spec.ts | 1 | 1091 |
| tests/host/delegation/delegation-terminal.spec.ts | 1 | 526 |
| tests/host/hub/hub-pulse.spec.ts | 1 | 766 |
| tests/host/index/host-loader-and-testkit.spec.ts | 1 | 030 |
| tests/host/index/inject-reentrancy.spec.ts | 1 | 074 |
| tests/host/logging/rotating-log.spec.ts | 1 | 1077 |
| tests/host/prompt/language-policy.spec.ts | 1 | 713 |
| tests/host/run-bundle/for-each-agent.spec.ts | 1 | 523 |
| tests/host/startup/startup-store.spec.ts | 1 | 123 |
| tests/host/startup/startup-workspace.spec.ts | 1 | 685 |
| tests/host/workspace/company-seats.spec.ts | 1 | 803 |
| tests/lib/accounting/board-decision.spec.ts | 1 | 998 |
| tests/lib/accounting/budget.spec.ts | 1 | 360 |
| tests/lib/company/charter-docs.spec.ts | 1 | 592 |
| tests/lib/company/collaboration-seats.spec.ts | 1 | 860 |
| tests/lib/company/duty-consult.spec.ts | 1 | 823 |
| tests/lib/company/viewer-seats.spec.ts | 1 | 889 |
| tests/lib/deliverables/deliverables-catalog.spec.ts | 1 | 502 |
| tests/lib/presence/doors.spec.ts | 1 | 369 |
| tests/lib/presence/pending-sources.spec.ts | 1 | 1038 |
| tests/lib/shared/parsers-fuzz.property.spec.ts | 1 | 339 |
| tests/lib/shared/path-sanitize.spec.ts | 1 | 997 |
| tests/lib/startup/startup-settings.spec.ts | 1 | 313 |
| tests/presets/delegation-retry.spec.ts | 1 | 049 |
| tests/presets/product-type-coverage.spec.ts | 1 | 519 |
| tests/presets/quality-loop.spec.ts | 1 | 428 |
| tests/presets/tuning-skill.spec.ts | 1 | 671 |
| tests/repo/ci-en-lane-coverage.spec.ts | 1 | 646 |
| tests/repo/pack/shipped-comments.spec.ts | 1 | 210 |
| tests/repo/release/dev-install.spec.ts | 1 | 424 |
| tests/repo/release/install-manual.spec.ts | 1 | 578 |
| tests/repo/structure/entry-import-graph.spec.ts | 1 | 206 |
| tests/repo/structure/face-boundaries.spec.ts | 1 | 208 |
| tests/repo/structure/pack-source.spec.ts | 1 | 263 |
| tests/session/motion-trajectory-oracle.spec.ts | 1 | 850 |
| tests/session/replay-logic.spec.ts | 1 | 867 |
| tests/session/tool-usage-audit.spec.ts | 1 | 1061 |
| tests/tools/behavior-eval-cases.spec.ts | 1 | 850 |
| tests/tools/behavior-eval-corpus.spec.ts | 1 | 443 |
| tests/tools/behavior-eval.spec.ts | 1 | 850 |
| tests/tools/bug-coverage-fixed-bugs.spec.ts | 1 | 895 |
| tests/tools/candidate-scan-assignments.spec.ts | 1 | 011 |
| tests/tools/cdp-driver-launch-retry.spec.ts | 1 | 645 |
| tests/tools/cdp-probe-company-session-pick.spec.ts | 1 | 642 |
| tests/tools/cdp-probe-phase-b-preflight.spec.ts | 1 | 634 |
| tests/tools/cdp-probe-session-menu-assertion.spec.ts | 1 | 633 |
| tests/tools/client-bundle.spec.ts | 1 | 296 |
| tests/tools/coverage-baseline.spec.ts | 1 | 203 |
| tests/tools/coverage-ratchet-retry.spec.ts | 1 | 665 |
| tests/tools/deliverables.spec.ts | 1 | 381 |
| tests/tools/dev-instance.spec.ts | 1 | 667 |
| tests/tools/e2e-runtime.spec.ts | 1 | 758 |
| tests/tools/hub-backup.spec.ts | 1 | 830 |
| tests/tools/markdown-lines-parity.spec.ts | 1 | 381 |
| tests/tools/markdown-table-parity.spec.ts | 1 | 356 |
| tests/tools/meta-shape-parity.spec.ts | 1 | 371 |
| tests/tools/question-stop.spec.ts | 1 | 022 |
| tests/tools/refactor-drift.spec.ts | 1 | 202 |
| tests/tools/retired-paths.spec.ts | 1 | 207 |
| tests/tools/ui-scene-seeded-session-click.spec.ts | 1 | 643 |
| tests/tools/window-contract.spec.ts | 1 | 759 |
| tests/tools/workspace-git-root.spec.ts | 1 | 574 |
| tests/tools/workspace-roots.spec.ts | 1 | 353 |
| tests/tools/zstd-frames.spec.ts | 1 | 1062 |

## 无具名守卫（候选缺口，按 opened 倒序）

| BUG | opened | slug |
|---|---|---|
| 183 | — | cold (epoch-001) |
| 180 | — | cold (epoch-001) |
| 179 | — | cold (epoch-001) |
| 175 | — | cold (epoch-001) |
| 174 | — | cold (epoch-001) |
| 171 | — | cold (epoch-001) |
| 167 | — | cold (epoch-001) |
| 163 | — | cold (epoch-001) |
| 161 | — | cold (epoch-001) |
| 159 | — | cold (epoch-001) |
| 158 | — | cold (epoch-001) |
| 155 | — | cold (epoch-001) |
| 154 | — | cold (epoch-001) |
| 151 | — | cold (epoch-001) |
| 146 | — | cold (epoch-001) |
| 142 | — | cold (epoch-001) |
| 141 | — | cold (epoch-001) |
| 137 | — | cold (epoch-001) |
| 136 | — | cold (epoch-001) |
| 135 | — | cold (epoch-001) |
| 132 | — | cold (epoch-001) |
| 131 | — | cold (epoch-001) |
| 130 | — | cold (epoch-001) |
| 129 | — | cold (epoch-001) |
| 127 | — | cold (epoch-001) |
| 125 | — | cold (epoch-001) |
| 122 | — | cold (epoch-001) |
| 120 | — | cold (epoch-001) |
| 116 | — | cold (epoch-001) |
| 115 | — | cold (epoch-001) |
| 113 | — | cold (epoch-001) |
| 112 | — | cold (epoch-001) |
| 111 | — | cold (epoch-001) |
| 110 | — | cold (epoch-001) |
| 109 | — | cold (epoch-001) |
| 108 | — | cold (epoch-001) |
| 107 | — | cold (epoch-001) |
| 106 | — | cold (epoch-001) |
| 105 | — | cold (epoch-001) |
| 104 | — | cold (epoch-001) |
| 102 | — | cold (epoch-001) |
| 101 | — | cold (epoch-001) |
| 100 | — | cold (epoch-001) |
| 099 | — | cold (epoch-001) |
| 098 | — | cold (epoch-001) |
| 097 | — | cold (epoch-001) |
| 096 | — | cold (epoch-001) |
| 095 | — | cold (epoch-001) |
| 094 | — | cold (epoch-001) |
| 093 | — | cold (epoch-001) |
| 092 | — | cold (epoch-001) |
| 091 | — | cold (epoch-001) |
| 090 | — | cold (epoch-001) |
| 089 | — | cold (epoch-001) |
| 088 | — | cold (epoch-001) |
| 087 | — | cold (epoch-001) |
| 086 | — | cold (epoch-001) |
| 085 | — | cold (epoch-001) |
| 084 | — | cold (epoch-001) |
| 083 | — | cold (epoch-001) |
| 082 | — | cold (epoch-001) |
| 081 | — | cold (epoch-001) |
| 080 | — | cold (epoch-001) |
| 078 | — | cold (epoch-003) |
| 076 | — | cold (epoch-003) |
| 075 | — | cold (epoch-003) |
| 073 | — | cold (epoch-003) |
| 071 | — | cold (epoch-003) |
| 070 | — | cold (epoch-001) |
| 069 | — | cold (epoch-001) |
| 068 | — | cold (epoch-001) |
| 067 | — | cold (epoch-001) |
| 066 | — | cold (epoch-003) |
| 065 | — | cold (epoch-003) |
| 064 | — | cold (epoch-003) |
| 063 | — | cold (epoch-003) |
| 062 | — | cold (epoch-003) |
| 061 | — | cold (epoch-003) |
| 050 | — | cold (epoch-001) |
| 048 | — | cold (epoch-001) |
| 046 | — | cold (epoch-001) |
| 044 | — | cold (epoch-001) |
| 043 | — | cold (epoch-001) |
| 042 | — | cold (epoch-001) |
| 041 | — | cold (epoch-001) |
| 040 | — | cold (epoch-001) |
| 039 | — | cold (epoch-001) |
| 038 | — | cold (epoch-001) |
| 037 | — | cold (epoch-001) |
| 036 | — | cold (epoch-001) |
| 035 | — | cold (epoch-001) |
| 034 | — | cold (epoch-001) |
| 032 | — | cold (epoch-001) |
| 031 | — | cold (epoch-001) |
| 029 | — | cold (epoch-001) |
| 026 | — | cold (epoch-001) |
| 025 | — | cold (epoch-001) |
| 024 | — | cold (epoch-001) |
| 023 | — | cold (epoch-001) |
| 017 | — | cold (epoch-001) |
| 015 | — | cold (epoch-001) |
| 012 | — | cold (epoch-001) |
| 010 | — | cold (epoch-001) |
| 009 | — | cold (epoch-001) |
| 007 | — | cold (epoch-001) |

## 有具名守卫

| BUG | opened | 守卫 |
|---|---|---|
| 008 | — | tests/tools/deliverables-audit.spec.ts |
| 011 | — | tests/tools/candidate-scan-assignments.spec.ts |
| 013 | — | tests/repo/security/tracked-secrets.spec.ts；tests/repo/security/tracked-token.spec.ts |
| 014 | — | tests/tools/converge-rules.spec.ts |
| 016 | — | tests/tools/converge-rules.spec.ts |
| 018 | — | tests/tools/authorship.spec.ts |
| 019 | — | tests/tools/deliverables-audit.spec.ts |
| 020 | — | tests/tools/converge-rules.spec.ts |
| 021 | — | tests/presets/presets.spec.ts |
| 022 | — | tests/tools/question-stop.spec.ts |
| 027 | — | tests/client/tabs/company-panels.spec.ts；tests/lib/presence/board.spec.ts |
| 028 | — | tests/tools/deliverables-audit.spec.ts |
| 030 | — | tests/host/index/host-loader-and-testkit.spec.ts；tests/session/session-diagnose.spec.ts |
| 033 | — | tests/host/cultivation/revoke-journal.spec.ts |
| 045 | — | tests/host/delegation/subagent-retry.spec.ts |
| 047 | — | tests/host/prompt/handbook.spec.ts；tests/presets/delegation-model.spec.ts |
| 049 | — | tests/presets/delegation-model.spec.ts；tests/presets/delegation-retry.spec.ts |
| 051 | — | tests/presets/delegation-composition.spec.ts；tests/presets/delegation-model.spec.ts |
| 052 | — | tests/evidence/surface-matrix.spec.ts |
| 053 | — | tests/host/delegation/subagent-retry.spec.ts |
| 054 | — | tests/tools/kb-seeds.spec.ts |
| 055 | — | tests/presets/presets.spec.ts |
| 056 | — | tests/tools/quality-loop.spec.ts |
| 057 | — | tests/host/commands/prd-command.spec.ts；tests/host/commands/req-command.spec.ts |
| 058 | — | tests/host/commands/deliverables-command.spec.ts；tests/host/commands/prd-command.spec.ts；tests/host/commands/req-command.spec.ts |
| 059 | — | tests/tools/quality-loop.spec.ts |
| 060 | — | tests/host/commands/prd-command.spec.ts；tests/host/commands/req-command.spec.ts |
| 072 | — | tests/host/prompt/delegation-contracts.spec.ts |
| 074 | — | tests/host/index/inject-reentrancy.spec.ts |
| 077 | — | tests/host/prompt/delegation-contracts.spec.ts |
| 079 | — | tests/host/delegation/seat.spec.ts；tests/host/prompt/delegation-contracts.spec.ts |
| 103 | — | tests/lib/presence/presence-board.spec.ts |
| 114 | — | tests/host/ledger/governance-export.spec.ts |
| 117 | — | tests/host/cultivation/cultivation-command.spec.ts |
| 118 | — | tests/lib/presence/presence-board.spec.ts |
| 119 | — | tests/host/startup/startup-prompt.spec.ts |
| 121 | — | tests/host/commands/settings-command.spec.ts |
| 123 | — | tests/host/startup/startup-store.spec.ts |
| 124 | — | tests/host/run-bundle/lease.spec.ts |
| 126 | — | tests/host/delegation/workflow-runs.spec.ts |
| 128 | — | tests/host/run-bundle/bootstrap.spec.ts |
| 133 | — | tests/host/commands/settings-command.spec.ts |
| 134 | — | tests/host/commands/prd-command.spec.ts |
| 138 | — | tests/host/ledger/catalog.spec.ts |
| 139 | — | tests/host/cultivation/cultivation-command.spec.ts |
| 143 | — | tests/host/run-bundle/bootstrap.spec.ts |
| 144 | — | tests/host/run-bundle/write-gate.spec.ts |
| 145 | — | tests/lib/presence/presence-board.spec.ts |
| 147 | — | tests/host/ledger/governance-export.spec.ts |
| 148 | — | tests/host/run-bundle/bundle-manifest.spec.ts |
| 149 | — | tests/host/run-bundle/write-gate.spec.ts |
| 152 | — | tests/lib/docs/markdown-shape.property.spec.ts；tests/lib/docs/prd-check.spec.ts |
| 153 | — | tests/lib/docs/prd-check.spec.ts |
| 156 | — | tests/host/contract/file-shape-agreement.spec.ts |
| 157 | — | tests/lib/docs/prd-check.spec.ts |
| 160 | — | tests/lib/docs/requirements-check.spec.ts |
| 162 | — | tests/lib/docs/prd-check.spec.ts |
| 164 | — | tests/lib/docs/prd-check.spec.ts |
| 165 | — | tests/lib/docs/prd-check.spec.ts |
| 166 | — | tests/lib/docs/prd-check.spec.ts |
| 168 | — | tests/lib/docs/prd-check.spec.ts |
| 169 | — | tests/lib/docs/requirements-check.spec.ts |
| 170 | — | tests/host/contract/file-shape-agreement.spec.ts |
| 172 | — | tests/lib/docs/prd-check.spec.ts |
| 173 | — | tests/lib/docs/prd-check.spec.ts |
| 176 | — | tests/lib/docs/prd-check.spec.ts |
| 177 | — | tests/checks/fix-evidence.test.ts |
| 178 | — | tests/checks/fix-evidence.test.ts |
| 181 | — | tests/checks/fix-evidence.test.ts；tests/host/contract/structure-agreement.spec.ts；tests/lib/docs/markdown-shape.property.spec.ts |
| 182 | — | tests/checks/fix-evidence.test.ts |
| 184 | 2026-11-15 | tests/repo/budget/vitest-coverage-thresholds.spec.ts |
| 185 | 2026-11-15 | tests/repo/structure/built-path-literals.spec.ts |
| 186 | 2026-11-15 | tests/repo/budget/asset-lanes.spec.ts |
| 187 | 2026-11-15 | tests/repo/docs/live-pointer-paths.spec.ts |
| 188 | 2026-11-15 | tests/repo/docs/live-pointer-paths.spec.ts |
| 189 | 2026-11-15 | tests/repo/docs/live-pointer-paths.spec.ts |
| 190 | 2026-11-15 | tests/repo/docs/live-pointer-paths.spec.ts |
| 191 | 2026-11-15 | tests/repo/docs/typecheck-coverage-claim.spec.ts |
| 192 | 2026-11-15 | tests/repo/budget/asset-lanes.spec.ts |
| 193 | 2026-11-15 | tests/repo/budget/vitest-coverage-thresholds.spec.ts |
| 194 | 2026-11-15 | tests/repo/docs/live-pointer-paths.spec.ts |
| 195 | 2026-11-15 | tests/repo/docs/live-pointer-paths.spec.ts |
| 196 | 2026-11-15 | tests/repo/docs/typecheck-coverage-claim.spec.ts |
| 197 | 2026-11-15 | tests/repo/structure/built-path-literals.spec.ts |
| 198 | 2026-11-15 | tests/repo/structure/built-path-literals.spec.ts |
| 199 | 2026-11-15 | tests/checks/pre-push-surfaces.test.ts |
| 200 | 2026-11-15 | tests/repo/budget/asset-lanes.spec.ts |
| 201 | 2026-11-15 | tests/checks/pre-push-surfaces.test.ts |
| 202 | 2026-11-15 | tests/tools/refactor-drift.spec.ts |
| 203 | 2026-11-15 | tests/tools/coverage-baseline.spec.ts |
| 204 | 2026-11-15 | tests/lib/accounting/ledger.spec.ts |
| 205 | 2026-11-15 | tests/repo/docs/live-pointer-paths.spec.ts |
| 206 | 2026-11-15 | tests/repo/structure/entry-import-graph.spec.ts |
| 207 | 2026-11-15 | tests/tools/retired-paths.spec.ts |
| 208 | 2026-11-15 | tests/repo/structure/face-boundaries.spec.ts |
| 209 | 2026-11-15 | tests/repo/docs/live-declarations.spec.ts |
| 210 | 2026-11-15 | tests/repo/pack/shipped-comments.spec.ts |
| 211 | 2026-11-15 | tests/repo/docs/live-declarations.spec.ts |
| 213 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 214 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 215 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 216 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 217 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 218 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 219 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 220 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 221 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 222 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 223 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 224 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 225 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 226 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 227 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 228 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 229 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 230 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 231 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 232 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 233 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 234 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 235 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 236 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 237 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 238 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 239 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 240 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 241 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 242 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 243 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 244 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 245 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 246 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 247 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 248 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 249 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 250 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 251 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 252 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 253 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 254 | 2026-11-15 | tests/host/run-bundle/lease.spec.ts |
| 255 | 2026-11-15 | tests/host/run-bundle/bundle-manifest.spec.ts |
| 256 | 2026-11-15 | tests/host/run-bundle/bundle-manifest.spec.ts；tests/repo/release/shipped-shape.spec.ts |
| 257 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 258 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 259 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 260 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 261 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 262 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 263 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts；tests/repo/structure/pack-source.spec.ts |
| 264 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts |
| 265 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts；tests/tools/content-contract.spec.ts |
| 266 | 2026-11-15 | tests/tools/content-contract.spec.ts |
| 267 | 2026-11-15 | tests/tools/content-contract.spec.ts |
| 268 | 2026-11-15 | tests/tools/content-contract.spec.ts；tests/tools/kb-seeds.spec.ts |
| 269 | 2026-11-15 | tests/tools/content-contract.spec.ts |
| 270 | 2026-11-15 | tests/tools/content-contract.spec.ts |
| 271 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts；tests/tools/dev-command.spec.ts |
| 272 | 2026-11-15 | tests/repo/release/shipped-shape.spec.ts；tests/tools/dev-command.spec.ts |
| 273 | 2026-11-15 | tests/tools/content-contract.spec.ts |
| 274 | 2026-11-15 | tests/tools/content-contract.spec.ts |
| 275 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 276 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 277 | 2026-11-15 | tests/client/tabs/company-panels.spec.ts；tests/lib/presence/board.spec.ts |
| 278 | 2026-11-15 | tests/client/tabs/company-panels.spec.ts |
| 279 | 2026-11-15 | tests/host/run-bundle/bundle-manifest.spec.ts |
| 280 | 2026-11-15 | tests/repo/release/docs-only.spec.ts |
| 281 | 2026-11-15 | tests/repo/release/docs-only.spec.ts |
| 282 | 2026-11-15 | tests/repo/release/docs-only.spec.ts |
| 283 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 284 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 285 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 286 | 2026-11-15 | tests/tools/deliverables-audit.spec.ts |
| 287 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 289 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 290 | 2026-11-15 | tests/client/startup/command-scope-hint.spec.ts |
| 291 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts；tests/client/cultivation/cultivation-data.spec.ts |
| 292 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/tabs/attention-tab.spec.ts |
| 293 | 2026-11-15 | tests/client/startup/command-scope-hint.spec.ts |
| 294 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts |
| 295 | 2026-11-15 | tests/client/wiring/attention.spec.ts |
| 296 | 2026-11-15 | tests/tools/client-bundle.spec.ts |
| 297 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/startup/startup-handlers.spec.ts；tests/client/startup/strategy-panel.spec.ts |
| 298 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/cultivation/cultivation-data.spec.ts；tests/client/tabs/deliverables-tab-states.spec.ts |
| 299 | 2026-11-15 | tests/client/wiring/attention-observers.spec.ts；tests/client/wiring/attention.spec.ts |
| 300 | 2026-11-15 | tests/lib/cultivation/cultivation-record-time.spec.ts |
| 301 | 2026-11-15 | tests/client/startup/strategy-panel.spec.ts |
| 302 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts；tests/client/cultivation/cultivation-data.spec.ts；tests/lib/cultivation/cultivation-record-time.spec.ts |
| 303 | 2026-11-15 | tests/client/tabs/ledger-tab.spec.ts |
| 304 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/contract/attention-parity.property.spec.ts |
| 305 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts |
| 306 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts；tests/client/cultivation/cultivation-data.spec.ts |
| 307 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts |
| 308 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 309 | 2026-11-15 | tests/lib/cultivation/cultivation.spec.ts |
| 310 | 2026-11-15 | tests/client/tabs/deliverables-tab-states.spec.ts |
| 311 | 2026-11-15 | tests/client/tabs/ledger-tab.spec.ts；tests/lib/accounting/ledger.spec.ts |
| 312 | 2026-11-15 | tests/client/wiring/attention-observers.spec.ts；tests/client/wiring/attention.spec.ts |
| 313 | 2026-11-15 | tests/lib/startup/startup-settings.spec.ts |
| 314 | 2026-11-15 | tests/client/startup/startup-handlers.spec.ts |
| 315 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts |
| 316 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 317 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts |
| 318 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts |
| 319 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts；tests/client/wiring/attention.spec.ts |
| 320 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts；tests/client/wiring/attention.spec.ts |
| 321 | 2026-11-15 | tests/client/cultivation/cultivation-data.spec.ts |
| 322 | 2026-11-15 | tests/client/cultivation/cultivation-data.spec.ts |
| 323 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/tabs/attention-tab.spec.ts |
| 324 | 2026-11-15 | tests/client/contract/catalog-contract.spec.ts |
| 325 | 2026-11-15 | tests/client/wiring/attention.spec.ts |
| 326 | 2026-11-15 | tests/host/commands/blocked-text.spec.ts；tests/host/cultivation/cultivation-command.spec.ts |
| 327 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts |
| 328 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts；tests/client/wiring/attention.spec.ts |
| 329 | 2026-11-15 | tests/client/ui/team-tool-card.spec.ts |
| 330 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts |
| 331 | 2026-11-15 | tests/client/wiring/attention-observers.spec.ts；tests/client/wiring/attention.spec.ts |
| 332 | 2026-11-15 | tests/client/contract/attention-history.spec.ts |
| 333 | 2026-11-15 | tests/client/ui/team-tool-card.spec.ts |
| 334 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts |
| 335 | 2026-11-15 | tests/client/cultivation/cultivation-copy.spec.ts；tests/lib/cultivation/cultivation-record-time.spec.ts |
| 336 | 2026-11-15 | tests/client/tabs/company-panels.spec.ts |
| 337 | 2026-11-15 | tests/client/tabs/dag-panel.spec.ts |
| 338 | 2026-11-15 | tests/host/commands/command-language.spec.ts；tests/host/commands/prd-command.spec.ts；tests/host/commands/settings-command.spec.ts；tests/lib/docs/prd-check.spec.ts；tests/lib/docs/requirements-check.spec.ts |
| 339 | 2026-11-15 | tests/lib/shared/parsers-fuzz.property.spec.ts |
| 340 | 2026-11-15 | tests/client/cultivation/cultivation-copy.spec.ts；tests/tools/company-static-audit.spec.ts |
| 341 | 2026-11-15 | tests/client/company-client-composition.spec.ts；tests/client/ui/brand.spec.ts |
| 342 | 2026-11-15 | tests/host/prompt/handbook.spec.ts |
| 343 | 2026-11-15 | tests/host/commands/req-command.spec.ts |
| 344 | 2026-11-15 | tests/host/delegation/subagent-retry.spec.ts |
| 345 | 2026-11-15 | tests/host/run-bundle/lease.spec.ts |
| 346 | 2026-11-15 | tests/host/ledger/presented-domain.spec.ts |
| 347 | 2026-11-15 | tests/tools/deliverables-catalog-tools.spec.ts |
| 348 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 349 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 350 | 2026-11-15 | tests/client/cultivation/cultivation-compose-context.spec.ts |
| 351 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 352 | 2026-11-15 | tests/session/session-diagnose.spec.ts |
| 353 | 2026-11-15 | tests/tools/workspace-roots.spec.ts |
| 354 | 2026-11-15 | tests/client/tabs/company-panels.spec.ts |
| 355 | 2026-11-15 | tests/client/cultivation/cultivation-data.spec.ts |
| 356 | 2026-11-15 | tests/lib/accounting/ledger.spec.ts；tests/tools/deliverables-catalog-tools.spec.ts；tests/tools/markdown-table-parity.spec.ts |
| 357 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 358 | 2026-11-15 | tests/client/tabs/company-panels.spec.ts |
| 359 | 2026-11-15 | tests/client/wiring/attention.spec.ts |
| 360 | 2026-11-15 | tests/lib/accounting/budget.spec.ts |
| 361 | 2026-11-15 | tests/lib/shared/text-and-status.spec.ts |
| 362 | 2026-11-15 | tests/host/ledger/catalog.spec.ts；tests/tools/deliverables-catalog-tools.spec.ts |
| 363 | 2026-11-15 | tests/client/wiring/error-ring.spec.ts |
| 364 | 2026-11-15 | tests/client/wiring/instance-guard.spec.ts |
| 365 | 2026-11-15 | tests/client/contract/company-stream.spec.ts |
| 366 | 2026-11-15 | tests/client/cultivation/cultivation-context-data.spec.ts；tests/client/cultivation/cultivation-context-picker.spec.ts；tests/client/wiring/company-context-wiring.spec.ts |
| 367 | 2026-11-15 | tests/host/commands/signoff-language.spec.ts；tests/lib/accounting/signoff.spec.ts |
| 368 | 2026-11-15 | tests/client/ui/brand.spec.ts；tests/lib/docs/yaml-scalar.spec.ts |
| 369 | 2026-11-15 | tests/host/workspace/workspace-doors.spec.ts；tests/lib/presence/doors.spec.ts |
| 370 | 2026-11-15 | tests/lib/docs/requirements-check.spec.ts |
| 371 | 2026-11-15 | tests/tools/meta-shape-parity.spec.ts |
| 372 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 373 | 2026-11-15 | tests/host/commands/delivery-command.spec.ts |
| 374 | 2026-11-15 | tests/host/commands/req-command.spec.ts |
| 375 | 2026-11-15 | tests/host/commands/delivery-command.spec.ts |
| 376 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 377 | 2026-11-15 | tests/host/ledger/governance-export.spec.ts |
| 378 | 2026-11-15 | tests/host/cultivation/cultivation-maintenance.spec.ts |
| 379 | 2026-11-15 | tests/host/cultivation/cultivation-maintenance.spec.ts |
| 380 | 2026-11-15 | tests/host/commands/delivery-command.spec.ts；tests/lib/docs/markdown-shape.property.spec.ts |
| 381 | 2026-11-15 | tests/tools/deliverables.spec.ts；tests/tools/markdown-lines-parity.spec.ts |
| 382 | 2026-11-15 | tests/lib/docs/requirements-check.spec.ts |
| 383 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 384 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 385 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 386 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 387 | 2026-11-15 | tests/client/ui/client-css.spec.ts；tests/client/ux/company-hub-tabs.spec.ts |
| 388 | 2026-11-15 | tests/client/contract/attention-parity.property.spec.ts；tests/client/tabs/attention-tab.spec.ts；tests/client/wiring/attention.spec.ts |
| 389 | 2026-11-15 | tests/client/ux/signoff-card.spec.ts；tests/host/commands/signoff-language.spec.ts |
| 390 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts；tests/client/tabs/company-tabs-body.spec.ts；tests/client/ux/company-hq.spec.ts；tests/lib/presence/presence-board.spec.ts；tests/lib/shared/text-and-status.spec.ts |
| 391 | 2026-11-15 | tests/client/cultivation/cultivation-copy.spec.ts；tests/client/i18n/locales.spec.ts；tests/client/tabs/panel-frame.spec.ts |
| 392 | 2026-11-15 | tests/client/ux/signoff-card.spec.ts |
| 393 | 2026-11-15 | tests/client/startup/command-scope-hint.spec.ts；tests/client/ux/ambient-chrome.spec.ts；tests/client/ux/company-hq.spec.ts；tests/client/ux/contextual-actions.spec.ts；tests/client/wiring/company-context-wiring.spec.ts |
| 394 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/startup/startup-handlers.spec.ts；tests/client/startup/strategy-panel.spec.ts；tests/client/ui/brand.spec.ts |
| 395 | 2026-11-15 | tests/client/tabs/dag-panel.spec.ts；tests/client/tabs/deliverables-tab-states.spec.ts |
| 396 | 2026-11-15 | tests/client/cultivation/cultivation-compose-context.spec.ts；tests/client/cultivation/cultivation-context-picker.spec.ts |
| 397 | 2026-11-15 | tests/client/cultivation/cultivation-board-actions.spec.ts；tests/client/cultivation/cultivation-compose-context.spec.ts；tests/client/tabs/dag-panel.spec.ts；tests/client/wiring/instance-guard.spec.ts |
| 398 | 2026-11-15 | tests/client/tabs/deliverables-tab-states.spec.ts；tests/client/tabs/panel-frame.spec.ts；tests/client/ui/client-css.spec.ts；tests/client/ux/ambient-chrome.spec.ts；tests/client/ux/company-hq.spec.ts |
| 399 | 2026-11-15 | tests/client/ux/company-hq.spec.ts；tests/client/ux/company-triggers-shortcuts.spec.ts；tests/client/ux/company-turn-tail.spec.ts |
| 400 | 2026-11-15 | tests/client/cultivation/cultivation-board-actions.spec.ts；tests/client/cultivation/cultivation-context-picker.spec.ts；tests/client/cultivation/cultivation-data.spec.ts；tests/client/startup/command-scope-hint.spec.ts；tests/client/ux/ambient-chrome.spec.ts |
| 401 | 2026-11-15 | tests/client/tabs/company-panels.spec.ts；tests/client/ux/signoff-card.spec.ts；tests/client/wiring/attention.spec.ts；tests/client/wiring/error-relay.spec.ts；tests/client/wiring/error-ring.spec.ts |
| 402 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 403 | 2026-11-15 | tests/client/tabs/panel-frame.spec.ts；tests/client/ui/client-css.spec.ts；tests/client/ux/company-hq.spec.ts；tests/client/ux/company-hub-tabs.spec.ts；tests/client/wiring/instance-guard.spec.ts |
| 404 | 2026-11-15 | tests/client/cultivation/cultivation-board-actions.spec.ts；tests/client/ux/ambient-chrome.spec.ts；tests/client/wiring/attention-source.spec.ts |
| 405 | 2026-11-15 | tests/client/cultivation/cultivation-context.spec.ts；tests/client/cultivation/cultivation-copy.spec.ts；tests/host/cultivation/cultivation-command.spec.ts；tests/host/cultivation/cultivation-context.spec.ts；tests/host/run-bundle/write-gate.spec.ts |
| 406 | 2026-11-15 | tests/checks/pre-push-surfaces.test.ts |
| 407 | 2026-11-15 | tests/checks/pre-push-surfaces.test.ts |
| 408 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts |
| 409 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 410 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 411 | 2026-11-15 | tests/client/ui/client-css.spec.ts；tests/client/ux/company-resources.spec.ts |
| 412 | 2026-11-15 | tests/client/tabs/deliverables-tab-states.spec.ts；tests/client/ui/client-css.spec.ts |
| 413 | 2026-11-15 | tests/client/cultivation/cultivation-board-actions.spec.ts |
| 414 | 2026-11-15 | tests/client/ux/company-triggers-shortcuts.spec.ts |
| 415 | 2026-11-15 | tests/client/cultivation/cultivation-context.spec.ts；tests/client/ux/company-hq.spec.ts |
| 416 | 2026-11-15 | tests/client/ux/company-resources.spec.ts |
| 417 | 2026-11-15 | tests/client/ux/company-turn-tail.spec.ts；tests/client/ux/company-user-text.spec.ts |
| 418 | 2026-11-15 | tests/client/tabs/dag-panel.spec.ts；tests/client/tabs/deliverables-tab-states.spec.ts |
| 419 | 2026-11-15 | tests/client/startup/strategy-panel.spec.ts；tests/client/ui/client-css.spec.ts；tests/client/ux/signoff-card.spec.ts |
| 420 | 2026-11-15 | tests/host/commands/req-command.spec.ts；tests/lib/docs/prd-check.spec.ts；tests/lib/docs/requirements-check.spec.ts |
| 421 | 2026-11-15 | tests/host/commands/delivery-command.spec.ts；tests/host/commands/prd-gate.spec.ts |
| 422 | 2026-11-15 | tests/checks/audit-scripts.test.ts；tests/tools/authorship.spec.ts；tests/tools/deliverables-audit.spec.ts |
| 423 | 2026-11-15 | tests/session/session-diagnose.spec.ts |
| 424 | 2026-11-15 | tests/repo/release/dev-install.spec.ts |
| 425 | 2026-11-15 | tests/presets/network-channel.spec.ts |
| 426 | 2026-11-15 | tests/presets/network-channel.spec.ts |
| 427 | 2026-11-15 | tests/presets/network-channel.spec.ts |
| 428 | 2026-11-15 | tests/presets/network-channel.spec.ts；tests/presets/quality-loop.spec.ts |
| 429 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 430 | 2026-11-15 | tests/presets/presets.spec.ts |
| 432 | 2026-11-15 | tests/client/wiring/attention.spec.ts；tests/host/contract/dsh-producer-consumer-contract.spec.ts |
| 433 | 2026-11-15 | tests/host/contract/dsh-producer-consumer-contract.spec.ts；tests/host/delegation/company-session-pulse.spec.ts |
| 434 | 2026-11-15 | tests/host/delegation/company-session-pulse.spec.ts |
| 435 | 2026-11-15 | tests/host/delegation/company-session-pulse.spec.ts |
| 436 | 2026-11-15 | tests/client/wiring/attention.spec.ts；tests/host/contract/dsh-producer-consumer-contract.spec.ts；tests/host/delegation/company-session-pulse.spec.ts |
| 437 | 2026-11-15 | tests/host/delegation/company-session-pulse.spec.ts |
| 438 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts；tests/client/wiring/attention-source.spec.ts |
| 439 | 2026-11-15 | tests/client/startup/strategy-panel.spec.ts；tests/client/wiring/company-slot-register.spec.ts |
| 440 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 441 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 442 | 2026-11-15 | tests/presets/presets.spec.ts |
| 443 | 2026-11-15 | tests/tools/behavior-eval-corpus.spec.ts |
| 444 | 2026-11-15 | tests/host/index/host-loader-composition.spec.ts |
| 445 | 2026-11-15 | tests/client/ui/role-badge.spec.ts；tests/client/ux/session-chrome.spec.ts |
| 446 | 2026-11-15 | tests/client/ux/company-hq.spec.ts；tests/host/delegation/company-session-pulse.spec.ts |
| 447 | 2026-11-15 | tests/client/i18n/locales.spec.ts；tests/client/tabs/deliverables-tab-states.spec.ts |
| 448 | 2026-11-15 | tests/client/ux/company-user-text.spec.ts |
| 449 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 450 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/wiring/attention-source.spec.ts |
| 451 | 2026-11-15 | tests/client/contract/scoped-store.spec.ts；tests/client/startup/startup-handlers.spec.ts；tests/client/startup/strategy-panel.spec.ts |
| 452 | 2026-11-15 | tests/client/cultivation/cultivation-data.spec.ts |
| 453 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 454 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 455 | 2026-11-15 | tests/client/wiring/attention-source.spec.ts |
| 456 | 2026-11-15 | tests/host/delegation/company-session-pulse.spec.ts |
| 457 | 2026-11-15 | tests/host/ledger/presented-domain.spec.ts |
| 458 | 2026-11-15 | tests/client/contract/attention-history.spec.ts |
| 459 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 460 | 2026-11-15 | tests/client/tabs/company-tab-registration.spec.ts |
| 461 | 2026-11-15 | tests/client/wiring/company-context-wiring.spec.ts |
| 462 | 2026-11-15 | tests/host/workspace/workspace-doors.spec.ts |
| 463 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 464 | 2026-11-15 | tests/client/tabs/company-tab-registration.spec.ts；tests/client/wiring/member-navigation.spec.ts |
| 465 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts |
| 466 | 2026-11-15 | tests/host/index/host-loader-composition.spec.ts；tests/host/ledger/presented-domain.spec.ts |
| 467 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts；tests/host/delegation/compliance-guards.spec.ts |
| 468 | 2026-11-15 | tests/client/cultivation/cultivation-compose-context.spec.ts；tests/client/cultivation/cultivation-context-data.spec.ts |
| 469 | 2026-11-15 | tests/client/ux/contextual-actions.spec.ts |
| 470 | 2026-11-15 | tests/host/delegation/seat.spec.ts；tests/host/prompt/delegation-contracts.spec.ts；tests/host/prompt/handbook.spec.ts；tests/host/startup/startup-prompt.spec.ts |
| 471 | 2026-11-15 | tests/host/index/host-loader-composition.spec.ts |
| 472 | 2026-11-15 | tests/client/ui/brand.spec.ts |
| 473 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/contract/workspace-text.spec.ts；tests/client/tabs/attention-tab.spec.ts |
| 474 | 2026-11-15 | tests/host/index/host-loader-composition.spec.ts |
| 475 | 2026-11-15 | tests/host/workspace/workspace-doors.spec.ts |
| 476 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 477 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts；tests/host/ledger/presented-domain.spec.ts；tests/host/run-bundle/runtime-guard.spec.ts |
| 478 | 2026-11-15 | tests/host/ledger/presented-domain.spec.ts |
| 479 | 2026-11-15 | tests/host/ledger/presented-domain.spec.ts |
| 480 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 481 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 482 | 2026-11-15 | tests/client/ux/company-hq.spec.ts；tests/client/wiring/company-context-wiring.spec.ts |
| 483 | 2026-11-15 | tests/client/tabs/company-tab-registration.spec.ts；tests/client/wiring/company-slot-register.spec.ts |
| 484 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 485 | 2026-11-15 | tests/client/cultivation/cultivation-compose-context.spec.ts；tests/client/cultivation/cultivation-context-data.spec.ts |
| 486 | 2026-11-15 | tests/client/ux/company-triggers-shortcuts.spec.ts |
| 487 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 488 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 489 | 2026-11-15 | tests/client/ux/company-resources.spec.ts |
| 490 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/cultivation/cultivation-compose-context.spec.ts |
| 491 | 2026-11-15 | tests/lib/docs/requirements-check.spec.ts |
| 492 | 2026-11-15 | tests/lib/docs/requirements-check.spec.ts |
| 493 | 2026-11-15 | tests/host/delegation/company-session-pulse.spec.ts |
| 494 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts |
| 495 | 2026-11-15 | tests/lib/docs/prd-check.spec.ts |
| 496 | 2026-11-15 | tests/presets/tool-surface-consistency.spec.ts |
| 497 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 498 | 2026-11-15 | tests/host/cultivation/cultivation-context.spec.ts |
| 499 | 2026-11-15 | tests/host/cultivation/cultivation-context.spec.ts |
| 500 | 2026-11-15 | tests/client/cultivation/cultivation-context.spec.ts |
| 501 | 2026-11-15 | tests/host/delegation/subagent-retry.spec.ts |
| 502 | 2026-11-15 | tests/lib/deliverables/deliverables-catalog.spec.ts |
| 503 | 2026-11-15 | tests/lib/docs/markdown-shape.property.spec.ts |
| 504 | 2026-11-15 | tests/lib/docs/requirements-check.spec.ts |
| 505 | 2026-11-15 | tests/lib/docs/requirements-check.spec.ts |
| 506 | 2026-11-15 | tests/lib/docs/prd-check.spec.ts |
| 507 | 2026-11-15 | tests/host/run-bundle/bootstrap.spec.ts |
| 508 | 2026-11-15 | tests/host/index/host-loader-composition.spec.ts |
| 509 | 2026-11-15 | tests/host/index/host-loader-composition.spec.ts；tests/host/workspace/session-company-root.spec.ts |
| 510 | 2026-11-15 | tests/host/commands/command-language.spec.ts |
| 511 | 2026-11-15 | tests/host/commands/settings-command.spec.ts |
| 512 | 2026-11-15 | tests/host/commands/delivery-command.spec.ts |
| 513 | 2026-11-15 | tests/host/commands/req-command.spec.ts |
| 514 | 2026-11-15 | tests/host/commands/command-language.spec.ts；tests/host/commands/signoff-language.spec.ts |
| 515 | 2026-11-15 | tests/client/ui/team-tool-card.spec.ts |
| 516 | 2026-11-15 | tests/client/ui/client-css.spec.ts；tests/client/ux/signoff-card.spec.ts |
| 517 | 2026-11-15 | tests/client/tabs/deliverables-tab-states.spec.ts |
| 518 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/wiring/title-state.spec.ts |
| 519 | 2026-11-15 | tests/content/doc-examples-contract.spec.ts；tests/presets/product-type-coverage.spec.ts |
| 520 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts；tests/presets/tool-surface-consistency.spec.ts |
| 521 | 2026-11-15 | tests/presets/presets.spec.ts |
| 522 | 2026-11-15 | tests/client/ux/company-resources.spec.ts |
| 523 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts；tests/host/run-bundle/for-each-agent.spec.ts |
| 524 | 2026-11-15 | tests/host/delegation/company-session-pulse.spec.ts |
| 525 | 2026-11-15 | tests/host/delegation/company-session-pulse.spec.ts |
| 526 | 2026-11-15 | tests/host/contract/dsh-producer-consumer-contract.spec.ts；tests/host/delegation/company-session-pulse.spec.ts；tests/host/delegation/delegation-terminal.spec.ts |
| 527 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts；tests/host/fs/workspace-fence-rules.spec.ts；tests/host/fs/workspace-fence.spec.ts |
| 528 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts |
| 529 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts；tests/host/run-bundle/runtime-guard.spec.ts |
| 530 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 531 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 532 | 2026-11-15 | tests/host/startup/startup-prompt.spec.ts；tests/host/startup/startup-watch.spec.ts |
| 533 | 2026-11-15 | tests/client/ux/company-hq.spec.ts；tests/host/contract/dsh-producer-consumer-contract.spec.ts |
| 534 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 535 | 2026-11-15 | tests/client/tabs/attention-tab.spec.ts；tests/client/wiring/attention-source.spec.ts |
| 536 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 537 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 538 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 539 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 540 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/tabs/attention-tab.spec.ts；tests/client/ux/company-hq.spec.ts；tests/host/contract/dsh-producer-consumer-contract.spec.ts |
| 541 | 2026-11-15 | tests/client/cultivation/cultivation-compose-context.spec.ts；tests/client/ux/contextual-actions.spec.ts |
| 542 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 543 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts；tests/host/commands/req-command.spec.ts；tests/lib/docs/requirements-check.spec.ts |
| 544 | 2026-11-15 | tests/client/company-client-composition.spec.ts |
| 545 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 546 | 2026-11-15 | tests/client/ux/company-resources.spec.ts |
| 547 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 548 | 2026-11-15 | tests/client/ux/company-resources.spec.ts |
| 549 | 2026-11-15 | tests/client/ux/register-s2-ux.spec.ts |
| 550 | 2026-11-15 | tests/client/ux/ambient-chrome.spec.ts |
| 551 | 2026-11-15 | tests/client/ui/client-css.spec.ts；tests/client/wiring/instance-guard.spec.ts |
| 552 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts |
| 553 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts |
| 554 | 2026-11-15 | tests/client/ux/register-s1-ux.spec.ts |
| 555 | 2026-11-15 | tests/lib/delegation/delegation-tree.spec.ts |
| 556 | 2026-11-15 | tests/client/ux/company-triggers-shortcuts.spec.ts |
| 557 | 2026-11-15 | tests/client/wiring/attention.spec.ts |
| 558 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts |
| 559 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 560 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 561 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 562 | 2026-11-15 | tests/client/company-ui-journeys.spec.ts；tests/client/cultivation/cultivation-compose-context.spec.ts |
| 563 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/tabs/attention-tab.spec.ts；tests/client/wiring/attention-source.spec.ts |
| 564 | 2026-11-15 | tests/client/company-ui-journeys.spec.ts；tests/client/startup/strategy-panel.spec.ts |
| 565 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 566 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 567 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 568 | 2026-11-15 | tests/client/contract/catalog-contract.spec.ts |
| 569 | 2026-11-15 | tests/client/wiring/dock-tab-strip-in-view.spec.ts |
| 570 | 2026-11-15 | tests/client/wiring/sidebar-tree-keyboard.spec.ts |
| 571 | 2026-11-15 | tests/client/ui/settings-narrow-layout.spec.ts |
| 572 | 2026-11-15 | tests/client/wiring/new-session-focus-return.spec.ts |
| 573 | 2026-11-15 | tests/client/company-ui-journeys.spec.ts；tests/client/wiring/session-archive-fallback.spec.ts |
| 574 | 2026-11-15 | tests/tools/workspace-git-root.spec.ts |
| 575 | 2026-11-15 | tests/checks/dev-instance-and-probe.test.ts |
| 576 | 2026-11-15 | tests/host/commands/command-language.spec.ts；tests/host/ledger/presented-domain.spec.ts |
| 577 | 2026-11-15 | tests/repo/pack/pack-engines.spec.ts |
| 578 | 2026-11-15 | tests/repo/pack/pack-engines.spec.ts；tests/repo/release/install-manual.spec.ts |
| 579 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts；tests/client/cultivation/cultivation-copy.spec.ts |
| 580 | 2026-11-15 | tests/repo/structure/dev-entry-guards.spec.ts |
| 581 | 2026-11-15 | tests/client/ui/role-badge.spec.ts；tests/client/ux/session-chrome.spec.ts |
| 582 | 2026-11-15 | tests/client/contract/company-data-lifecycle.spec.ts；tests/client/startup/strategy-panel.spec.ts；tests/client/tabs/company-tabs-body.spec.ts |
| 583 | 2026-11-15 | tests/client/ux/company-hub-tabs.spec.ts；tests/client/ux/delegation-invariants.spec.ts；tests/client/ux/huddle-ribbon.spec.ts |
| 584 | 2026-11-15 | tests/client/ux/delegation-invariants.spec.ts；tests/lib/delegation/delegation-tree.spec.ts |
| 585 | 2026-11-15 | tests/client/tabs/dag-panel.spec.ts；tests/client/ux/company-hub-tabs.spec.ts；tests/client/ux/delegation-invariants.spec.ts |
| 586 | 2026-11-15 | tests/client/ui/settings-narrow-layout.spec.ts |
| 587 | 2026-11-15 | tests/client/ui/client-css.spec.ts；tests/client/ux/huddle-ribbon.spec.ts |
| 588 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 589 | 2026-11-15 | tests/client/wiring/dock-tab-strip-in-view.spec.ts |
| 590 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 591 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts；tests/client/ui/client-css.spec.ts |
| 592 | 2026-11-15 | tests/client/ui/brand.spec.ts；tests/lib/company/charter-docs.spec.ts |
| 593 | 2026-11-15 | tests/client/ux/company-guide.spec.ts；tests/client/ux/register-s2-ux.spec.ts |
| 594 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 595 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 596 | 2026-11-15 | tests/client/ux/company-hub-tabs.spec.ts |
| 597 | 2026-11-15 | tests/client/wiring/attention-observers.spec.ts |
| 598 | 2026-11-15 | tests/client/ux/huddle-ribbon.spec.ts；tests/lib/delegation/delegation-tree.spec.ts |
| 599 | 2026-11-15 | tests/client/ux/company-turn-tail.spec.ts |
| 600 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 601 | 2026-11-15 | tests/client/ux/company-hq.spec.ts；tests/client/wiring/company-session-adapters.spec.ts |
| 602 | 2026-11-15 | tests/client/tabs/company-tabs-body.spec.ts；tests/client/ux/company-triggers-shortcuts.spec.ts；tests/client/wiring/member-navigation.spec.ts |
| 603 | 2026-11-15 | tests/client/ux/company-hub-tabs.spec.ts |
| 604 | 2026-11-15 | tests/client/ux/board-decision-card.spec.ts |
| 605 | 2026-11-15 | tests/client/tabs/company-tab-registration.spec.ts |
| 606 | 2026-11-15 | tests/client/wiring/new-session-focus-return.spec.ts；tests/client/wiring/sidebar-tree-keyboard.spec.ts |
| 607 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 608 | 2026-11-15 | tests/client/ui/brand.spec.ts |
| 609 | 2026-11-15 | tests/client/ui/styles-contrast.spec.ts |
| 610 | 2026-11-15 | tests/client/company-client-lifecycle-and-surface.spec.ts |
| 611 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 612 | 2026-11-15 | tests/client/company-client-lifecycle-and-surface.spec.ts |
| 613 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 614 | 2026-11-15 | tests/client/ui/client-css.spec.ts；tests/client/wiring/sidebar-tree-keyboard.spec.ts |
| 615 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 616 | 2026-11-15 | tests/client/ui/delegation-card.spec.ts |
| 617 | 2026-11-15 | tests/client/ui/team-tool-card.spec.ts |
| 618 | 2026-11-15 | tests/client/ux/company-guide.spec.ts；tests/client/ux/company-triggers-shortcuts.spec.ts |
| 619 | 2026-11-15 | tests/client/ux/company-hq.spec.ts |
| 620 | 2026-11-15 | tests/client/wiring/session-archive-fallback.spec.ts；tests/client/wiring/sidebar-tree-keyboard.spec.ts |
| 621 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/ux/delegation-invariants.spec.ts；tests/client/wiring/attention-source.spec.ts；tests/client/wiring/member-navigation.spec.ts；tests/lib/delegation/delegation-tree.spec.ts |
| 622 | 2026-11-15 | tests/client/ux/company-hq.spec.ts；tests/client/ux/company-hub-tabs.spec.ts |
| 623 | 2026-11-15 | tests/lib/presence/presence-board.spec.ts |
| 624 | 2026-11-15 | tests/client/contract/attention-history.spec.ts；tests/client/contract/company-data-lifecycle.spec.ts；tests/client/tabs/attention-tab.spec.ts |
| 625 | 2026-11-15 | tests/client/ux/board-decision-card.spec.ts |
| 626 | 2026-11-15 | tests/client/ux/signoff-card.spec.ts；tests/lib/accounting/signoff.spec.ts |
| 627 | 2026-11-15 | tests/client/ux/company-resources.spec.ts |
| 628 | 2026-11-15 | tests/client/startup/strategy-panel.spec.ts；tests/client/ux/company-hq.spec.ts；tests/client/ux/inline-coaching-overlay.spec.ts |
| 629 | 2026-11-15 | tests/client/cultivation/cultivation-actions.spec.ts；tests/client/cultivation/cultivation-board-actions.spec.ts；tests/host/cultivation/cultivation-command.spec.ts；tests/lib/cultivation/cultivation.spec.ts |
| 630 | 2026-11-15 | tests/tools/seed-session.spec.ts |
| 631 | 2026-11-15 | tests/tools/browser-audit.spec.ts |
| 632 | 2026-11-15 | tests/client/ui/client-css.spec.ts |
| 633 | 2026-11-15 | tests/tools/cdp-probe-session-menu-assertion.spec.ts |
| 634 | 2026-11-15 | tests/tools/cdp-probe-phase-b-preflight.spec.ts |
| 635 | 2026-11-15 | tests/tools/seed-session.spec.ts |
| 636 | 2026-11-15 | tests/client/ux/subagent-chat-title.spec.ts |
| 637 | 2026-11-15 | tests/client/tabs/company-tab-registration.spec.ts |
| 638 | 2026-11-15 | tests/tools/browser-audit.spec.ts |
| 639 | 2026-11-15 | tests/client/cultivation/cultivation-copy.spec.ts |
| 640 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts |
| 641 | 2026-11-15 | tests/tools/seed-session.spec.ts |
| 642 | 2026-11-15 | tests/tools/cdp-probe-company-session-pick.spec.ts |
| 643 | 2026-11-15 | tests/tools/ui-scene-seeded-session-click.spec.ts |
| 644 | 2026-11-15 | tests/client/ui/client-css.spec.ts；tests/client/ux/company-guide.spec.ts |
| 645 | 2026-11-15 | tests/tools/cdp-driver-launch-retry.spec.ts |
| 646 | 2026-11-15 | tests/repo/ci-en-lane-coverage.spec.ts |
| 647 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 648 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 649 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 650 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 651 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 652 | 2026-11-15 | tests/host/ledger/presented-domain.spec.ts |
| 653 | 2026-11-15 | tests/host/run-bundle/lease.spec.ts |
| 654 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts；tests/host/ledger/catalog.spec.ts |
| 655 | 2026-11-15 | tests/tools/browser-audit.spec.ts |
| 656 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts |
| 657 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 658 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 659 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 660 | 2026-11-15 | tests/host/commands/delivery-command.spec.ts |
| 661 | 2026-11-15 | tests/host/commands/req-command.spec.ts |
| 662 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts；tests/client/cultivation/cultivation-data.spec.ts；tests/host/cultivation/cultivation-command.spec.ts |
| 663 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 664 | 2026-11-15 | tests/host/fs/safe-file.spec.ts |
| 665 | 2026-11-15 | tests/tools/coverage-ratchet-retry.spec.ts |
| 666 | 2026-11-15 | tests/client/cultivation/cultivation-board.spec.ts；tests/client/cultivation/cultivation-data.spec.ts；tests/client/ux/company-guide.spec.ts；tests/host/fs/safe-file.spec.ts；tests/tools/browser-audit.spec.ts |
| 667 | 2026-11-15 | tests/tools/dev-instance.spec.ts |
| 668 | 2026-11-15 | tests/client/ux/subagent-chat-title.spec.ts |
| 669 | 2026-11-15 | tests/client/ux/cultivation-selection-action.spec.ts |
| 670 | 2026-11-15 | tests/client/ux/inline-coaching-overlay.spec.ts |
| 671 | 2026-11-15 | tests/presets/tuning-skill.spec.ts |
| 672 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 673 | 2026-11-15 | tests/client/ux/inline-coaching-overlay.spec.ts |
| 674 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 675 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 676 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 677 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts；tests/host/commands/settings-command.spec.ts |
| 678 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts |
| 679 | 2026-11-15 | tests/client/ux/subagent-chat-title.spec.ts |
| 680 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 681 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 682 | 2026-11-15 | tests/tools/quality-loop.spec.ts |
| 683 | 2026-11-15 | tests/host/prompt/handbook.spec.ts |
| 684 | 2026-11-15 | tests/client/cultivation/cultivation-context-data.spec.ts |
| 685 | 2026-11-15 | tests/host/commands/delivery-command.spec.ts；tests/host/commands/prd-command.spec.ts；tests/host/commands/req-command.spec.ts；tests/host/startup/startup-workspace.spec.ts |
| 686 | 2026-11-15 | tests/host/cultivation/cultivation-command.spec.ts |
| 687 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 688 | 2026-11-15 | tests/host/contract/tool-pipeline-testkit.spec.ts；tests/host/delegation/compliance-guards.spec.ts |
| 689 | 2026-11-15 | tests/host/workspace/session-company-root.spec.ts |
| 690 | 2026-11-15 | tests/client/wiring/session-archive-fallback.spec.ts |
| 691 | 2026-11-15 | tests/client/cultivation/cultivation-actions.spec.ts；tests/client/ux/inline-coaching-overlay.spec.ts |
| 692 | 2026-11-15 | tests/client/ux/inline-coaching-overlay.spec.ts |
| 693 | 2026-11-15 | tests/client/ux/cultivation-selection-action.spec.ts |
| 694 | 2026-11-15 | tests/host/workspace/session-company-root.spec.ts |
| 695 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 696 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 697 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 698 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 699 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 700 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 701 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 702 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts |
| 703 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts |
| 704 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 705 | 2026-11-15 | tests/tools/quality-loop.spec.ts |
| 706 | 2026-11-15 | tests/host/index/host-loader-composition.spec.ts；tests/host/workspace/session-company-root.spec.ts |
| 707 | 2026-11-15 | tests/host/ledger/catalog.spec.ts |
| 708 | 2026-11-15 | tests/host/cultivation/cultivation-regressions.spec.ts |
| 709 | 2026-11-15 | tests/host/contract/cultivation-skill-loader.spec.ts；tests/host/cultivation/cultivation-regressions.spec.ts |
| 710 | 2026-11-15 | tests/host/cultivation/cultivation-regressions.spec.ts |
| 711 | 2026-11-15 | tests/client/cultivation/cultivation-data.spec.ts；tests/host/cultivation/cultivation-regressions.spec.ts |
| 712 | 2026-11-15 | tests/host/cultivation/cultivation-regressions.spec.ts |
| 713 | 2026-11-15 | tests/host/prompt/language-policy.spec.ts |
| 714 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts |
| 715 | 2026-11-15 | tests/host/contract/tool-pipeline-testkit.spec.ts；tests/host/delegation/subagent-retry.spec.ts |
| 716 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts；tests/host/fs/workspace-fence.spec.ts |
| 755 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts；tests/host/fs/workspace-fence.spec.ts |
| 756 | 2026-11-15 | tests/host/delegation/duty-tool-guard.spec.ts；tests/host/delegation/no-progress-gate.spec.ts；tests/host/fs/workspace-fence.spec.ts |
| 757 | 2026-11-15 | tests/host/workspace/company-disk-independence.spec.ts |
| 758 | 2026-11-15 | tests/tools/e2e-runtime.spec.ts |
| 759 | 2026-11-15 | tests/tools/window-contract.spec.ts |
| 760 | 2026-11-15 | tests/host/run-bundle/lease.spec.ts |
| 761 | 2026-11-15 | tests/tools/deploy-assets.spec.ts |
| 762 | 2026-11-15 | tests/tools/deploy-assets.spec.ts |
| 763 | 2026-11-15 | tests/host/company-node/hub-duty.spec.ts；tests/tools/deploy-assets.spec.ts |
| 764 | 2026-11-15 | tests/host/hub/hub-store.spec.ts；tests/tools/deploy-assets.spec.ts |
| 765 | 2026-11-15 | tests/host/hub/hub-server.spec.ts |
| 766 | 2026-11-15 | tests/host/hub/hub-pulse.spec.ts |
| 767 | 2026-11-15 | tests/host/hub/hub-server.spec.ts |
| 768 | 2026-11-15 | tests/host/hub/hub-server.spec.ts |
| 769 | 2026-11-15 | tests/host/hub/hub-server.spec.ts |
| 770 | 2026-11-15 | tests/host/hub/hub-server.spec.ts；tests/host/hub/hub-store.spec.ts |
| 771 | 2026-11-15 | tests/host/hub/hub-server.spec.ts；tests/host/hub/hub-store.spec.ts |
| 772 | 2026-11-15 | tests/host/hub/hub-server.spec.ts |
| 773 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 774 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 775 | 2026-11-15 | tests/lib/company/collaboration-inbox.spec.ts |
| 776 | 2026-11-15 | tests/client/ux/company-hq.spec.ts；tests/lib/company/collaboration-inbox.spec.ts |
| 777 | 2026-11-15 | tests/host/company-node/collaboration-inbox-store.spec.ts；tests/host/company-node/hub-duty.spec.ts |
| 778 | 2026-11-15 | tests/host/company-node/collaboration-inbox-store.spec.ts |
| 779 | 2026-11-15 | tests/host/cultivation/interface-card-and-seat-gate.spec.ts；tests/lib/company/collaboration-inbox.spec.ts |
| 780 | 2026-11-15 | tests/host/commands/signoff-file.spec.ts |
| 781 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts；tests/lib/company/collaboration-inbox.spec.ts |
| 782 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts |
| 783 | 2026-11-15 | tests/host/company-node/hub-pulse-sync.spec.ts |
| 784 | 2026-11-15 | tests/host/company-node/hub-pulse-sync.spec.ts |
| 785 | 2026-11-15 | tests/tools/deploy-assets.spec.ts |
| 786 | 2026-11-15 | tests/host/company-node/hub-pulse-sync.spec.ts |
| 787 | 2026-11-15 | tests/host/company-node/hub-pulse-sync.spec.ts |
| 788 | 2026-11-15 | tests/host/company-node/owner-answer-relay.spec.ts |
| 789 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 790 | 2026-11-15 | tests/host/company-node/hub-pulse-sync.spec.ts |
| 791 | 2026-11-15 | tests/host/company-node/hub-duty.spec.ts |
| 792 | 2026-11-15 | tests/host/cultivation/interface-card-and-seat-gate.spec.ts |
| 793 | 2026-11-15 | tests/host/company-node/collaboration-inbox-store.spec.ts；tests/host/company-node/hub-duty.spec.ts |
| 794 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts |
| 795 | 2026-11-15 | tests/lib/company/collaboration-inbox.spec.ts |
| 796 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 797 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts；tests/host/fs/workspace-fence.spec.ts |
| 798 | 2026-11-15 | tests/host/fs/workspace-fence.spec.ts |
| 799 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts |
| 800 | 2026-11-15 | tests/host/cultivation/revoke-journal.spec.ts |
| 801 | 2026-11-15 | tests/host/commands/prd-gate.spec.ts；tests/host/ledger/catalog.spec.ts |
| 802 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts；tests/host/fs/workspace-fence-rules.spec.ts |
| 803 | 2026-11-15 | tests/host/index/apply-lifecycle.spec.ts；tests/host/workspace/company-seats.spec.ts |
| 804 | 2026-11-15 | tests/host/hub/hub-server.spec.ts；tests/host/hub/hub-store.spec.ts |
| 805 | 2026-11-15 | tests/host/hub/hub-server.spec.ts |
| 806 | 2026-11-15 | tests/checks/deploy-scripts.test.ts；tests/tools/deploy-assets.spec.ts |
| 807 | 2026-11-15 | tests/host/company-node/collaboration-inbox-store.spec.ts；tests/host/company-node/owner-answer-relay.spec.ts；tests/lib/company/collaboration-inbox.spec.ts |
| 808 | 2026-11-15 | tests/host/company-node/duty-tools.spec.ts；tests/host/delegation/duty-tool-guard.spec.ts |
| 809 | 2026-11-15 | tests/host/company-node/duty-host.spec.ts；tests/host/index/apply-lifecycle.spec.ts |
| 810 | 2026-11-15 | tests/host/company-node/collaboration-inbox-store.spec.ts |
| 811 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 812 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/ux/company-hq.spec.ts；tests/client/wiring/attention-source.spec.ts |
| 813 | 2026-11-15 | tests/presets/delegation-composition.spec.ts |
| 814 | 2026-11-15 | tests/tools/deploy-assets.spec.ts |
| 815 | 2026-11-15 | tests/tools/deploy-assets.spec.ts |
| 816 | 2026-11-15 | tests/checks/gates-negative.test.ts；tests/repo/security/tracked-secrets.spec.ts |
| 817 | 2026-11-15 | tests/host/commands/signoff-file.spec.ts |
| 818 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 819 | 2026-11-15 | tests/host/company-node/collaboration-inbox-store.spec.ts |
| 820 | 2026-11-15 | tests/host/company-node/hub-duty.spec.ts；tests/host/company-node/provider.spec.ts；tests/host/hub/hub-store.spec.ts |
| 821 | 2026-11-15 | tests/host/company-node/hub-duty.spec.ts；tests/host/hub/hub-server.spec.ts |
| 822 | 2026-11-15 | tests/host/company-node/collaboration-inbox-store.spec.ts；tests/lib/company/collaboration-inbox.spec.ts |
| 823 | 2026-11-15 | tests/host/company-node/duty-shell.spec.ts；tests/host/company-node/owner-answer-relay.spec.ts；tests/lib/company/duty-consult.spec.ts；tests/lib/company/duty-owner-answer.spec.ts |
| 824 | 2026-11-15 | tests/host/company-node/consult-http-route.spec.ts |
| 825 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 826 | 2026-11-15 | tests/host/commands/deliverables-command.spec.ts；tests/host/cultivation/cultivation-command.spec.ts；tests/host/delegation/compliance-guards.spec.ts；tests/host/fs/workspace-fence.spec.ts；tests/host/workspace/session-company-root.spec.ts |
| 827 | 2026-11-15 | tests/host/ledger/governance-export.spec.ts |
| 828 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/client/ux/company-hq.spec.ts；tests/client/wiring/viewer-seats.spec.ts |
| 829 | 2026-11-15 | tests/client/cultivation/cultivation-data.spec.ts；tests/client/preset-picker/curated-preset-picker.spec.ts；tests/client/ux/company-hq.spec.ts；tests/client/ux/inline-coaching-overlay.spec.ts |
| 830 | 2026-11-15 | tests/checks/deploy-scripts.test.ts；tests/tools/hub-backup.spec.ts；tests/tools/team.spec.ts |
| 831 | 2026-11-15 | tests/checks/gates-negative.test.ts；tests/repo/budget/asset-lanes.spec.ts |
| 832 | 2026-11-15 | tests/tools/deploy-assets.spec.ts |
| 833 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts |
| 834 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts |
| 835 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts |
| 836 | 2026-11-15 | tests/host/fs/safe-file.spec.ts |
| 837 | 2026-11-15 | tests/host/workspace/session-company-root.spec.ts |
| 838 | 2026-11-15 | tests/lib/company/duty-owner-answer.spec.ts |
| 839 | 2026-11-15 | tests/lib/company/shared-doc-paths.spec.ts |
| 840 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 841 | 2026-11-15 | tests/host/company-node/hub-docs.spec.ts |
| 842 | 2026-11-15 | tests/host/hub/hub-store.spec.ts |
| 843 | 2026-11-15 | tests/host/commands/signoff-file.spec.ts |
| 844 | 2026-11-15 | tests/client/company-client-composition.spec.ts；tests/client/contract/workspace-text.spec.ts |
| 845 | 2026-11-15 | tests/client/contract/workspace-text.spec.ts；tests/lib/company/collaboration-inbox.spec.ts |
| 846 | 2026-11-15 | tests/tools/deploy-assets.spec.ts |
| 847 | 2026-11-15 | tests/checks/deploy-scripts.test.ts |
| 848 | 2026-11-15 | tests/repo/security/tracked-secrets.spec.ts；tests/repo/security/tracked-token.spec.ts |
| 849 | 2026-11-15 | tests/checks/gates-negative.test.ts |
| 850 | 2026-11-15 | tests/session/motion-trajectory-oracle.spec.ts；tests/tools/behavior-eval-cases.spec.ts；tests/tools/behavior-eval.spec.ts；tests/tools/verifier-calibration.spec.ts |
| 851 | 2026-11-15 | tests/host/delegation/compliance-guards.spec.ts |
| 852 | 2026-11-15 | tests/host/cultivation/fs-record-sandbox.spec.ts |
| 853 | 2026-11-15 | tests/host/fs/workspace-fence-rules.spec.ts |
| 854 | 2026-11-15 | tests/host/delegation/duty-tool-guard.spec.ts；tests/host/run-bundle/runtime-guard.spec.ts |
| 855 | 2026-11-15 | tests/host/hub/hub-server.spec.ts；tests/host/hub/hub-store.spec.ts |
| 856 | 2026-11-15 | tests/host/company-node/duty-agent.spec.ts |
| 857 | 2026-11-15 | tests/lib/company/collaboration-inbox.spec.ts |
| 858 | 2026-11-15 | tests/host/company-node/hub-duty.spec.ts |
| 859 | 2026-11-15 | tests/host/workspace/company-disk-independence.spec.ts |
| 860 | 2026-11-15 | tests/lib/company/collaboration-seats.spec.ts |
| 861 | 2026-11-15 | tests/host/company-node/provider.spec.ts |
| 862 | 2026-11-15 | tests/host/company-node/hub-pulse-sync.spec.ts |
| 863 | 2026-11-15 | tests/client/cultivation/cultivation-context-data.spec.ts；tests/client/ux/company-hub-tabs.spec.ts；tests/client/ux/contextual-actions.spec.ts；tests/client/ux/session-chrome.spec.ts |
| 864 | 2026-11-15 | tests/client/startup/startup-handlers.spec.ts；tests/client/ux/company-hq.spec.ts |
| 865 | 2026-12-21 | tests/checks/deploy-scripts.test.ts；tests/tools/deploy-assets.spec.ts；tests/tools/team.spec.ts |
| 866 | 2026-12-21 | tests/repo/release/docs-only.spec.ts；tests/repo/release/shipped-shape.spec.ts；tests/tools/team-migration.spec.ts |
| 867 | 2026-12-21 | tests/checks/company-root-carriers.test.ts；tests/checks/fix-evidence.test.ts；tests/checks/gates-negative.test.ts；tests/repo/budget/asset-lanes.spec.ts；tests/repo/structure/src-layering.spec.ts；tests/session/replay-logic.spec.ts；tests/tools/company-static-audit.spec.ts |
| 868 | 2026-12-21 | tests/host/fs/workspace-fence-rules.spec.ts |
| 869 | 2026-12-21 | tests/host/company-node/hub-docs.spec.ts |
| 870 | 2026-12-21 | tests/host/company-node/hub-docs.spec.ts |
| 871 | 2026-12-21 | tests/host/hub/hub-store.spec.ts |
| 872 | 2026-12-21 | tests/lib/company/collaboration-inbox.spec.ts |
| 873 | 2026-12-21 | tests/checks/fix-evidence.test.ts |
| 874 | 2026-12-21 | tests/repo/security/tracked-secrets.spec.ts |
| 876 | 2026-12-21 | tests/tools/deploy-assets.spec.ts |
| 877 | 2026-12-21 | tests/tools/team.spec.ts |
| 878 | 2026-12-21 | tests/checks/ci-security-gates-round2.test.ts |
| 879 | 2026-12-21 | tests/checks/ci-security-gates-round2.test.ts |
| 880 | 2026-12-21 | tests/tools/docker-verify.spec.ts |
| 881 | 2026-12-21 | tests/tools/deploy-assets.spec.ts |
| 882 | 2026-12-21 | tests/lib/company/collaboration-inbox.spec.ts |
| 883 | 2026-12-21 | tests/host/company-node/hub-duty.spec.ts |
| 884 | 2026-12-21 | tests/host/fs/workspace-fence-rules.spec.ts |
| 885 | 2026-12-21 | tests/host/workspace/session-company-root.spec.ts |
| 886 | 2026-12-21 | tests/host/cultivation/revoke-journal.spec.ts |
| 887 | 2026-12-21 | tests/host/ledger/catalog.spec.ts |
| 888 | 2026-12-21 | tests/lib/company/collaboration-inbox.spec.ts |
| 889 | 2026-12-21 | tests/lib/company/viewer-seats.spec.ts |
| 890 | 2026-12-21 | tests/checks/ci-security-gates-round2.test.ts |
| 891 | 2026-12-21 | tests/checks/ci-security-gates-round2.test.ts |
| 892 | 2026-12-21 | tests/client/contract/workspace-text.spec.ts |
| 893 | 2026-12-21 | tests/lib/company/collaboration-inbox.spec.ts |
| 894 | 2026-12-21 | tests/host/company-node/hub-duty.spec.ts |
| 895 | 2026-12-21 | tests/tools/bug-coverage-fixed-bugs.spec.ts |
| 896 | 2026-12-21 | tests/tools/verifier-calibration.spec.ts |
| 897 | 2026-12-21 | tests/host/ledger/catalog.spec.ts |
| 898 | 2026-12-21 | tests/client/contract/workspace-text.spec.ts |
| 899 | 2026-12-21 | tests/client/wiring/company-session-adapters.spec.ts |
| 900 | 2026-12-21 | tests/lib/docs/requirements-check.spec.ts |
| 901 | 2026-12-21 | tests/lib/docs/prd-check.spec.ts |
| 902 | 2026-12-21 | tests/lib/docs/prd-check.spec.ts |
| 903 | 2026-12-21 | tests/lib/company/collaboration-inbox.spec.ts |
| 904 | 2026-12-21 | tests/lib/company/collaboration-inbox.spec.ts |
| 905 | 2026-12-21 | tests/client/contract/workspace-text.spec.ts |
| 906 | 2026-12-21 | tests/client/contract/workspace-text.spec.ts |
| 907 | 2026-12-21 | tests/tools/deploy-assets.spec.ts |
| 908 | 2026-12-21 | tests/host/company-node/hub-duty.spec.ts |
| 909 | 2026-12-21 | tests/repo/release/shipped-shape.spec.ts |
| 910 | 2026-12-21 | tests/checks/gates-negative.test.ts |
| 911 | 2026-12-21 | tests/tools/docker-verify.spec.ts |
| 912 | 2026-12-21 | tests/host/startup/startup-watch.spec.ts |
| 913 | 2026-12-21 | tests/client/cultivation/cultivation-context-data.spec.ts |
| 914 | 2026-12-21 | tests/lib/docs/delivery-check.spec.ts |
| 915 | 2026-12-21 | tests/lib/docs/delivery-check.spec.ts |
| 916 | 2026-12-21 | tests/host/company-node/duty-shell.spec.ts |
| 917 | 2026-12-21 | tests/host/hub/hub-server.spec.ts |
| 918 | 2026-12-21 | tests/host/run-bundle/bootstrap.spec.ts |
| 919 | 2026-12-21 | tests/host/cultivation/revoke-journal.spec.ts |
| 920 | 2026-12-21 | tests/tools/deploy-assets.spec.ts |
| 921 | 2026-12-21 | tests/host/company-node/provider.spec.ts |
| 922 | 2026-12-21 | tests/client/tabs/attention-tab.spec.ts |
| 923 | 2026-12-21 | tests/checks/gates-negative.test.ts |
| 924 | 2026-12-21 | tests/client/contract/workspace-text.spec.ts |
| 925 | 2026-12-21 | tests/checks/fix-evidence.test.ts |
| 926 | 2026-12-22 | tests/tools/company-static-audit.spec.ts |
| 927 | 2026-12-22 | tests/tools/company-static-audit.spec.ts |
| 928 | 2026-12-22 | tests/tools/company-static-audit.spec.ts |
| 929 | 2026-12-22 | tests/tools/company-static-audit.spec.ts |
| 930 | 2026-12-22 | tests/host/commands/delivery-command.spec.ts；tests/host/commands/req-command.spec.ts |
| 931 | 2026-12-22 | tests/client/tabs/attention-tab.spec.ts |
| 932 | 2026-12-22 | tests/host/company-node/hub-duty.spec.ts |
| 933 | 2026-12-22 | tests/host/company-node/duty-shell.spec.ts |
| 934 | 2026-12-22 | tests/host/cultivation/cultivation-command-edges.spec.ts |
| 935 | 2026-12-22 | tests/host/cultivation/cultivation-command-edges.spec.ts |
| 936 | 2026-12-22 | tests/host/delegation/company-session-pulse.spec.ts |
| 937 | 2026-12-22 | tests/host/delegation/compliance-guards.spec.ts |
| 938 | 2026-12-22 | tests/client/wiring/attention-source.spec.ts |
| 939 | 2026-12-22 | tests/lib/docs/requirements-check.spec.ts |
| 941 | 2026-12-22 | tests/host/ledger/catalog.spec.ts |
| 942 | 2026-12-22 | tests/lib/docs/requirements-check.spec.ts |
| 943 | 2026-12-22 | tests/client/contract/workspace-text.spec.ts |
| 944 | 2026-12-22 | tests/tools/team-migration.spec.ts |
| 945 | 2026-12-22 | tests/host/fs/safe-file.spec.ts；tests/host/fs/workspace-fence-rules.spec.ts |
| 946 | 2026-12-22 | tests/client/tabs/attention-tab.spec.ts |
| 947 | 2026-12-22 | tests/host/cultivation/revoke-journal.spec.ts |
| 948 | 2026-12-22 | tests/host/cultivation/revoke-journal.spec.ts |
| 949 | 2026-12-22 | tests/host/cultivation/cultivation-context.spec.ts |
| 950 | 2026-12-22 | tests/host/cultivation/cultivation-context.spec.ts |
| 951 | 2026-12-22 | tests/host/cultivation/revoke-journal.spec.ts |
| 952 | 2026-12-22 | tests/host/cultivation/cultivation-context.spec.ts |
| 953 | 2026-12-22 | tests/host/cultivation/cultivation-command-edges.spec.ts |
| 954 | 2026-12-22 | tests/host/cultivation/cultivation-command-edges.spec.ts |
| 955 | 2026-12-22 | tests/lib/cultivation/cultivation-record-time.spec.ts |
| 956 | 2026-12-22 | tests/client/cultivation/cultivation-actions.spec.ts |
| 957 | 2026-12-22 | tests/client/cultivation/cultivation-context-data.spec.ts |
| 958 | 2026-12-22 | tests/client/cultivation/cultivation-compose-context.spec.ts |
| 959 | 2026-12-22 | tests/client/cultivation/cultivation-compose-context.spec.ts |
| 960 | 2026-12-22 | tests/client/cultivation/cultivation-actions.spec.ts |
| 961 | 2026-12-22 | tests/client/cultivation/cultivation-actions.spec.ts |
| 962 | 2026-12-22 | tests/client/cultivation/cultivation-data.spec.ts |
| 963 | 2026-12-22 | tests/host/company-node/hub-docs.spec.ts |
| 964 | 2026-12-22 | tests/host/company-node/hub-docs.spec.ts；tests/host/fs/safe-file.spec.ts |
| 965 | 2026-12-22 | tests/host/company-node/hub-docs.spec.ts |
| 966 | 2026-12-22 | tests/host/company-node/hub-docs.spec.ts |
| 967 | 2026-12-22 | tests/host/company-node/hub-docs.spec.ts |
| 968 | 2026-12-22 | tests/host/company-node/hub-docs.spec.ts |
| 969 | 2026-12-22 | tests/host/hub/hub-server.spec.ts；tests/host/hub/hub-store.spec.ts |
| 970 | 2026-12-22 | tests/host/company-node/hub-duty.spec.ts |
| 971 | 2026-12-22 | tests/lib/company/collaboration-inbox.spec.ts |
| 972 | 2026-12-22 | tests/lib/company/duty-owner-answer.spec.ts |
| 973 | 2026-12-22 | tests/host/company-node/duty-sessions.spec.ts；tests/host/company-node/duty-shell.spec.ts |
| 974 | 2026-12-22 | tests/host/company-node/collaboration-inbox-store.spec.ts |
| 975 | 2026-12-22 | tests/host/company-node/collaboration-inbox-store.spec.ts；tests/lib/company/collaboration-inbox.spec.ts |
| 976 | 2026-12-22 | tests/host/company-node/provider.spec.ts |
| 977 | 2026-12-22 | tests/host/company-node/duty-sessions.spec.ts；tests/host/company-node/hub-duty.spec.ts |
| 978 | 2026-12-22 | tests/host/delegation/compliance-guards.spec.ts |
| 979 | 2026-12-22 | tests/host/delegation/compliance-guards.spec.ts |
| 980 | 2026-12-22 | tests/host/delegation/company-session-pulse.spec.ts |
| 981 | 2026-12-22 | tests/host/delegation/company-session-pulse.spec.ts |
| 982 | 2026-12-22 | tests/host/delegation/company-session-pulse.spec.ts |
| 983 | 2026-12-22 | tests/host/delegation/workflow-runs.spec.ts |
| 984 | 2026-12-22 | tests/host/delegation/duty-tool-guard.spec.ts；tests/host/delegation/seat.spec.ts；tests/lib/delegation/delegation-tree.spec.ts |
| 985 | 2026-12-22 | tests/client/ux/signoff-card.spec.ts |
| 986 | 2026-12-22 | tests/client/contract/catalog-contract.spec.ts |
| 987 | 2026-12-22 | tests/client/ux/company-resources.spec.ts |
| 988 | 2026-12-22 | tests/client/wiring/error-relay.spec.ts |
| 989 | 2026-12-22 | tests/client/wiring/instance-guard.spec.ts |
| 990 | 2026-12-22 | tests/client/contract/scoped-store.spec.ts |
| 991 | 2026-12-22 | tests/host/run-bundle/bootstrap.spec.ts |
| 992 | 2026-12-22 | tests/checks/ci-security-gates-round2.test.ts |
| 993 | 2026-12-22 | tests/checks/ci-security-gates-round2.test.ts |
| 994 | 2026-12-22 | tests/checks/ci-security-gates-round2.test.ts |
| 995 | 2026-12-22 | tests/checks/fix-evidence.test.ts |
| 996 | 2026-12-22 | tests/host/ledger/catalog.spec.ts |
| 997 | 2026-12-22 | tests/host/fs/workspace-fence-rules.spec.ts；tests/lib/shared/path-sanitize.spec.ts |
| 998 | 2026-12-22 | tests/lib/accounting/board-decision.spec.ts；tests/lib/accounting/signoff.spec.ts；tests/tools/deploy-assets.spec.ts |
| 999 | 2026-12-23 | tests/host/fs/workspace-fence-rules.spec.ts |
| 1000 | 2026-12-23 | tests/host/run-bundle/lease.spec.ts |
| 1001 | 2026-12-23 | tests/lib/company/collaboration-inbox.spec.ts |
| 1002 | 2026-12-23 | tests/repo/security/tracked-secrets.spec.ts |
| 1003 | 2026-12-23 | tests/host/delegation/company-session-pulse.spec.ts |
| 1004 | 2026-12-23 | tests/lib/accounting/signoff.spec.ts |
| 1005 | 2026-12-23 | tests/host/commands/signoff-tool-coverage.spec.ts |
| 1006 | 2026-12-23 | tests/host/commands/signoff-tool-coverage.spec.ts |
| 1007 | 2026-12-23 | tests/host/cultivation/cultivation-context.spec.ts |
| 1008 | 2026-12-23 | tests/host/delegation/compliance-guards.spec.ts |
| 1009 | 2026-12-23 | tests/host/delegation/compliance-guards.spec.ts |
| 1010 | 2026-12-23 | tests/host/delegation/compliance-guards.spec.ts |
| 1011 | 2026-12-23 | tests/client/ux/company-resources.spec.ts |
| 1012 | 2026-12-23 | tests/client/cultivation/cultivation-board-actions.spec.ts |
| 1013 | 2026-12-23 | tests/client/cultivation/cultivation-data.spec.ts |
| 1014 | 2026-12-23 | tests/host/hub/hub-store.spec.ts |
| 1015 | 2026-12-23 | tests/host/company-node/hub-duty.spec.ts |
| 1016 | 2026-12-23 | tests/host/company-node/collaboration-inbox-store.spec.ts |
| 1017 | 2026-12-23 | tests/host/delegation/no-progress-gate.spec.ts |
| 1018 | 2026-12-23 | tests/host/delegation/company-session-pulse.spec.ts |
| 1019 | 2026-12-23 | tests/host/cultivation/interface-card-and-seat-gate.spec.ts |
| 1020 | 2026-12-23 | tests/host/delegation/subagent-retry.spec.ts |
| 1021 | 2026-12-23 | tests/host/delegation/workflow-runs.spec.ts |
| 1022 | 2026-12-23 | tests/host/workspace/workspace-doors.spec.ts |
| 1023 | 2026-12-23 | tests/host/fs/safe-file-edges.spec.ts |
| 1024 | 2026-12-23 | tests/host/fs/safe-file-edges.spec.ts |
| 1025 | 2026-12-23 | tests/host/run-bundle/bundle-manifest.spec.ts |
| 1026 | 2026-12-23 | tests/host/run-bundle/bundle-manifest.spec.ts |
| 1027 | 2026-12-23 | tests/host/run-bundle/runtime-guard.spec.ts |
| 1028 | 2026-12-23 | tests/host/run-bundle/bootstrap.spec.ts |
| 1029 | 2026-12-23 | tests/host/ledger/governance-export.spec.ts |
| 1030 | 2026-12-23 | tests/host/ledger/catalog-secondary-guards.spec.ts |
| 1031 | 2026-12-23 | tests/host/ledger/catalog-secondary-guards.spec.ts |
| 1032 | 2026-12-23 | tests/host/ledger/presented-domain.spec.ts |
| 1033 | 2026-12-23 | tests/lib/company/shared-doc-paths.spec.ts |
| 1034 | 2026-12-23 | tests/lib/presence/presence-board.spec.ts |
| 1035 | 2026-12-23 | tests/lib/docs/delivery-check.spec.ts |
| 1036 | 2026-12-23 | tests/lib/presence/presence-board.spec.ts |
| 1037 | 2026-12-23 | tests/host/ledger/catalog.spec.ts |
| 1038 | 2026-12-23 | tests/lib/presence/pending-sources.spec.ts |
| 1039 | 2026-12-23 | tests/lib/delegation/delegation-tree.spec.ts |
| 1040 | 2026-12-23 | tests/lib/shared/text-and-status.spec.ts |
| 1041 | 2026-12-23 | tests/lib/docs/yaml-scalar.spec.ts |
| 1042 | 2026-12-23 | tests/lib/docs/prd-check.spec.ts |
| 1043 | 2026-12-23 | tests/lib/company/duty-owner-answer.spec.ts |
| 1044 | 2026-12-23 | tests/client/contract/catalog-contract.spec.ts；tests/client/ux/company-resources.spec.ts |
| 1045 | 2026-12-23 | tests/client/tabs/attention-tab-edge-paths.spec.ts |
| 1046 | 2026-12-23 | tests/client/wiring/attention-source.spec.ts |
| 1047 | 2026-12-23 | tests/client/ux/company-hq.spec.ts |
| 1048 | 2026-12-23 | tests/client/ux/company-hq.spec.ts；tests/client/ux/inline-coaching-overlay.spec.ts |
| 1049 | 2026-12-23 | tests/client/contract/workspace-text.spec.ts |
| 1050 | 2026-12-23 | tests/client/ui/team-tool-card.spec.ts |
| 1051 | 2026-12-23 | tests/client/startup/startup-handlers.spec.ts；tests/host/commands/settings-command.spec.ts |
| 1052 | 2026-12-23 | tests/client/startup/strategy-panel.spec.ts |
| 1053 | 2026-12-23 | tests/checks/gates-negative.test.ts |
| 1054 | 2026-12-23 | tests/repo/structure/src-layering.spec.ts |
| 1055 | 2026-12-23 | tests/checks/fix-evidence.test.ts |
| 1056 | 2026-12-23 | tests/checks/gates-negative.test.ts |
| 1057 | 2026-12-23 | tests/checks/ci-security-gates-round2.test.ts |
| 1058 | 2026-12-23 | tests/checks/ci-security-gates-round2.test.ts |
| 1059 | 2026-12-23 | tests/checks/ci-security-gates-round2.test.ts |
| 1060 | 2026-12-23 | tests/tools/deploy-assets.spec.ts |
| 1061 | 2026-12-23 | tests/session/tool-usage-audit.spec.ts；tests/tools/team-migration.spec.ts |
| 1062 | 2026-12-23 | tests/tools/zstd-frames.spec.ts |
| 1063 | 2026-12-23 | tests/host/run-bundle/bundle-manifest.spec.ts |
| 1072 | 2026-12-23 | tests/host/run-bundle/bootstrap.spec.ts |
| 1077 | 2026-12-23 | tests/host/logging/rotating-log.spec.ts |
| 1080 | 2026-12-23 | tests/host/company-node/duty-tools.spec.ts |
| 1091 | 2026-12-23 | tests/host/cultivation/method-migration.spec.ts |
| 1092 | 2026-12-23 | tests/host/ledger/governance-export.spec.ts |
| 1096 | 2026-12-23 | tests/host/commands/signoff-tool-coverage.spec.ts |
| 1128 | 2026-12-23 | tests/tools/team.spec.ts |
