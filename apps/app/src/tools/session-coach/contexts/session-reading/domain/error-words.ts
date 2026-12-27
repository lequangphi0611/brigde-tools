/**
 * Từ được phép hiện khi trích một dòng output (201 AC-14). Output của lệnh là chỗ bí mật hay lộ nhất, và một từ thường đứng trơ trong đó có
 * thể chính là mật khẩu, nên chỉ giữ từ có ở đây hoặc tên chương trình biết trước. Thêm từ thì phải là từ chung của câu lỗi, không phải tên
 * sản phẩm, khách hàng hay người.
 */
export const ERROR_WORDS: ReadonlySet<string> = new Set(
  `a an and any are as at be been before but by can cannot can't could couldn't did didn't do does doesn't don't during for from had has have hasn't haven't if in into is isn't it its may must no not
   of on only or out over please should so some such than that the then there these this to too try trying under until up use used using was wasn't were when where which while will with within without won't you your
   abort aborted aborting absolute access accessible across action active added address after again against agent all allow allowed allowing already also ambiguous another api app append application apply approval archive
   argument arguments array assert assertion attempt attempted attribute auth authenticate authentication authorized automatic available bad base because binary bind bit block blocked body boolean both branch break broken buffer
   build builtin byte bytes cache call called caller cancel canceled cancelled cannot certificate change changed changes channel char character characters check checking checkout child class clean client clone close closed code
   column command commands commit commits compile compiler complete completed condition config configuration configured conflict conflicts connect connected connecting connection consider constraint container content contents context
   continue convert copy core corrupt corrupted count create created creating credentials cron current currently cwd cycle daemon data database deadlock debug declaration declared default define defined delete deleted denied dependencies
   dependency deprecated descriptor destination detached detected device diff different directories directory disabled disk display does domain done double down download driver due dump duplicate duplicated each edit either element
   else empty enable enabled encoding encountered end ended engine enough ensure enter entity entries entry enum env environment eof error errors escape eval event exceeded exception exec executable execute executed executing
   execution exist existing exists exit exited expected expired explicit export expression extension external extra fail failed failing fails failure failures false fatal fetch field fields file filename files filesystem find first
   fix flag flags folder following forbidden force foreign format found function functions gateway generate generated generic get given global go goodbye got group guard handle handler handshake head header help hint history hook hooks
   host how id identifier identity ignore ignored ignoring illegal image import imported include incompatible incomplete incorrect indent indentation index info information init initial initialize input insert inside install installed
   instance instead insufficient integer interactive interface internal interrupt interrupted invalid invocation io issue issues item iterable job key keyword kill killed known label language last latest layer leading left length
   level library limit line lines link linked list literal load loading local lock locked log login long longer lookup loop lost main make malformed manifest many map master match matched matches matching max maximum maybe mean
   member memory merge merged message method migration minimum mismatch missing mode modified module modules more most mount moved multiple name named namespace native near need needed needs network never new newline next node non none
   nothing now null number object obsolete occurred off offset old once one online open opened opening operand operation operator option optional options order origin other otherwise output outside overflow overwritten own owner
   package packages page panic parameter parameters parent parse parsed parser parsing partial pass passed path paths pattern pending permission permissions permitted pipe plugin point pointer policy port position possible prefix
   present preserve previous primary print private process processes processing profile program project prompt properties property protected protocol provide provided provider proxy pull push query queue quota quote quoted range
   raw read readable reading ready reason received recent recognized recursion recursive redirect ref reference references refs refused refusing register registry regular reject rejected relation relative release reload remote
   remove removed rename repeated replace report repository request requested require required requirement requirements requires reserved reset resolve resolved resolving resource resources response restart restore result results
   resume retry return returned returning revision rewrite right role root row rule rules run running runtime sandbox save schema scope script search second seconds section see select selected self send sent separator sequence server
   service session set setting settings setup shared shell short show signal similar single size skip skipped skipping socket some something source space specified specify stack staged start started starting stash state statement
   status stderr stdin stdout step still stop stopped storage stream string structure stuck style submodule subprocess success successfully suggest supply support supported switch symbol symbolic sync syntax system table tag tags
   target task tasks template temporary terminal terminated test tests text third thread three time timed timeout times token tokens tool top total tracked tracking trailing transaction transfer transform tree true truncated tty two
   type types unable unauthorized unavailable unbound unclosed undefined unexpected unhandled unique unknown unless unmatched unmerged unrecognised unrecognized unreachable unresolved unset unstaged unsupported unterminated untracked
   update updated updating upload upstream url usage user users valid validate validation value values variable variables verify version versions via view virtual wait waiting want warn warning warnings way what whether whitespace
   whole width window working workspace worktree would wrapped writable write writing written wrong yet zero
   assertionerror attributeerror filenotfounderror importerror indexerror ioerror jsondecodeerror keyerror modulenotfounderror nameerror oserror permissionerror rangeerror referenceerror runtimeerror syntaxerror timeouterror traceback
   typeerror unicodedecodeerror unicodeencodeerror valueerror zerodivisionerror calledprocesserror brokenpipeerror eacces eaddrinuse ebusy econnrefused econnreset eexist eintegrity einval eisdir elifecycle emfile enoent enospc enotdir
   enotempty enotfound eperm epipe eresolve erofs etimedout err graphql http https json jsonpath yaml xml html css sql sqlite tcp udp tls ssl utf uid gid pid ppid ip dns cli stdlib unix linux posix windows`
    .trim()
    .split(/\s+/),
);
