// Desktop notification support via notify-send (libnotify).
// Falls back silently if notify-send is not available or no notification
// daemon is running.

const { execFile, execFileSync } = require('child_process');
const { existsSync } = require('fs');

const NOTIFY_BIN = 'notify-send';

function available() {
  try {
    if (existsSync('/usr/bin/notify-send')) return true;
    if (existsSync('/usr/local/bin/notify-send')) return true;
    execFileSync('command', ['-v', NOTIFY_BIN], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// Dismiss a notification by id over the org.freedesktop.Notifications bus.
// Best effort — failures are silent.
function closeById(id) {
  if (id == null) return;
  try {
    execFile('gdbus', [
      'call', '--session',
      '--dest', 'org.freedesktop.Notifications',
      '--object-path', '/org/freedesktop/Notifications',
      '--method', 'org.freedesktop.Notifications.CloseNotification',
      String(id),
    ], () => {});
  } catch { /* ignore */ }
}

// The first line of `notify-send --print-id` output is the numeric id.
function idFrom(stdout) {
  const line = String(stdout || '').split('\n').find((l) => /^\d+$/.test(l.trim()));
  const n = Number(line);
  return Number.isFinite(n) ? n : null;
}

// Fire a desktop notification. Never throws — failures are silent.
// Delegates to a subprocess so the main loop isn't blocked.
// Returns a handle with close() that dismisses the notification, or null.
function notify(summary, body, urgency) {
  if (!available()) return null;
  const args = [summary || 'shmakk'];
  if (body) args.push(body);
  args.push('--app-name=shmakk', '--category=im.received', '--print-id');
  if (urgency === 'critical') args.push('--urgency=critical');
  if (urgency === 'low') args.push('--urgency=low');

  let id = null;
  execFile(NOTIFY_BIN, args, (err, stdout) => {
    if (err) return;
    id = idFrom(stdout);
  });

  return { close() { closeById(id); } };
}

// Interactive notification with Yes/No action buttons.
// Returns { promise, proc, cancel, close } where:
//   promise resolves to 'yes', 'no', or null (dismissed/error)
//   cancel() aborts the wait (kills the subprocess)
//   close() dismisses the notification itself (removes it from the daemon)
function notifyAsk(summary, body) {
  if (!available()) return { promise: Promise.resolve(null), proc: null, cancel() {}, close() {} };

  const args = [
    summary || 'shmakk',
    body || '',
    '--app-name=shmakk',
    '--category=im.received',
    '--urgency=critical',
    '--expire-time=30000',
    '--action=yes=Yes',
    '--action=no=No',
    '--wait',
    '--print-id',
  ];

  let settled = false;
  let proc = null;
  let id = null;
  let head = '';

  const promise = new Promise((resolve) => {
    proc = execFile(NOTIFY_BIN, args, { timeout: 60000, encoding: 'utf8' }, (err, stdout) => {
      if (settled) return;
      settled = true;
      if (err) {
        resolve(null);
        return;
      }
      // Last line is the action name ('yes'/'no'); 'closed'/empty = dismissed.
      const lines = String(stdout || '').trim().split('\n').filter(Boolean);
      const action = (lines[lines.length - 1] || '').toLowerCase();
      resolve(action === 'yes' || action === 'no' ? action : null);
    });
    // The id is printed immediately, before the wait; capture it so close()
    // can dismiss the notification while it is still waiting for an answer.
    if (proc.stdout) {
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk) => {
        if (id != null) return;
        head += chunk;
        const nl = head.indexOf('\n');
        if (nl !== -1) id = idFrom(head.slice(0, nl));
      });
    }
  });

  return {
    promise,
    get proc() { return proc; },
    cancel() {
      if (settled) return;
      settled = true;
      try { proc.kill(); } catch {}
    },
    close() { closeById(id); },
  };
}

module.exports = { notify, notifyAsk, available };
