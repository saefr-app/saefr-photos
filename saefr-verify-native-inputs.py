#!/usr/bin/env python3
import os, sys, stat, json, hashlib, subprocess
from pathlib import PurePosixPath as P

UID = os.getuid()
REPO = "/home/kartik/.codex/worktrees/m13b431-security-foundation/saefr-photos"
BRANCH = "feat/m13b431-security-foundation"
HEAD = "cddbe53b58f64e2be9d2894e5473a245fbab7c27"
R1 = "/tmp/saefr-c2m1-final-3b4hi2sl"
R2 = "/tmp/saefr-fk-planner-ao87ae01"
R3 = "/tmp/saefr-native-writeback-kit-bf4myf1j"
ROOTS = {
    R1: ("evidence-manifest.json",
         "3acc374b59cf4410baf1cec06a1f6c7a2b46b6a4536155f027efe34a3f57d654", 3846, 19),
    R2: ("evidence-manifest.json",
         "8a3d1b989ee03ab208d94a6e4fb4bcfd0ccfc5aadd2a80678948bfd770ab7b3a", 7436, 39),
    R3: ("preparation-evidence-manifest.json",
         "20e758756e696cd3917b1ef14bc4b4f2119bf9e08961b1eee9d5434a4ddf2c13", 1891, 8),
}
INPUTS = {
    R1 + "/admission-policy-v2.json":
        ("24ac70f8e7d285afc9799a7109fa81fff4998a71a55274bf99941539bff0c576", 2405, 0o444),
    R2 + "/cumulative-review.patch":
        ("337e9a8de4925657565c5ba3e030ba14f421cb5940f35c7014ccd8e6d83cbd6b", 564792, 0o644),
    R3 + "/native_writeback.py":
        ("af85163ad6c2c37a88f544085633aa339a17fd78e61e0fa61ca972c7a34a2512", 22007, 0o644),
    R3 + "/source-authentication.json":
        ("982b34979b9116f3cb3dca58d6dc36b579ebf4480bd0c52c259602b92e663fd1", 10645, 0o644),
}
# Approved scope exception: these four exact historical subtrees are retained,
# but their contents are NOT authenticated. The pinned collector does not read
# or import them. No other extra entries are permitted, including in its kit.
ARCHIVAL_SUBTREES = {
    R1 + "/__pycache__",
    R1 + "/source",
    R2 + "/patch-base",
    R2 + "/source",
}
errors = []
allowed = {root: set() for root in ROOTS}

def fail(message):
    errors.append(message)
    print("[FAIL]", message)

def require(condition, message):
    if not condition:
        raise ValueError(message)

def canonical(path):
    require(isinstance(path, str) and path.startswith("/"), "Absolute path required")
    p = P(path)
    require(str(p) == path and ".." not in p.parts, "Noncanonical path: " + repr(path))
    return p

def open_safe(path, directory=False):
    parts = canonical(path).parts
    fd = os.open("/", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for part in parts[1:-1]:
            nxt = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = nxt
        flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
        if directory:
            flags |= os.O_DIRECTORY
        return os.open(parts[-1], flags, dir_fd=fd)
    finally:
        os.close(fd)

def safe_meta(s, path, directory=False, exact_mode=None):
    kind = stat.S_ISDIR(s.st_mode) if directory else stat.S_ISREG(s.st_mode)
    require(kind, "Wrong file type: " + repr(path))
    require(s.st_uid == UID, "Wrong owner: " + repr(path))
    mode = stat.S_IMODE(s.st_mode)
    require(not (mode & 0o7022), "Unsafe special/group/other-write bits: " + repr(path))
    if exact_mode is not None:
        require(mode == exact_mode, "Mode mismatch: " + repr(path))
    return mode

def signature(s):
    return (s.st_dev, s.st_ino, s.st_uid, s.st_gid, s.st_mode,
            s.st_size, s.st_mtime_ns, s.st_ctime_ns)

def verified(path, expected_hash, expected_size, exact_mode=None):
    fd = open_safe(path)
    try:
        before = os.fstat(fd)
        safe_meta(before, path, exact_mode=exact_mode)
        require(before.st_size == expected_size, "Size mismatch: " + repr(path))
        with os.fdopen(os.dup(fd), "rb") as f:
            data = f.read(expected_size + 1)
        require(len(data) == expected_size, "Read-size mismatch: " + repr(path))
        require(hashlib.sha256(data).hexdigest() == expected_hash,
                "SHA-256 mismatch: " + repr(path))
        require(signature(before) == signature(os.fstat(fd)),
                "File changed during verification: " + repr(path))
        return data
    finally:
        os.close(fd)

def inventory(root):
    expected = allowed[root]
    archival = {p for p in ARCHIVAL_SUBTREES if str(P(p).parent) == root}
    dirs = {root}
    for name in expected:
        p = P(name).parent
        while str(p) != root:
            require(str(p).startswith(root + "/"), "Inventory path escapes root")
            dirs.add(str(p))
            p = p.parent

    def walk(path):
        fd = open_safe(path, directory=True)
        try:
            safe_meta(os.fstat(fd), path, directory=True,
                      exact_mode=0o700 if path == root else None)
            names = set(os.listdir(fd))
            wanted = {P(x).name for x in expected | dirs | archival
                      if x != path and str(P(x).parent) == path}
            for name in sorted(wanted - names):
                fail("Missing inventory entry: " + repr(path + "/" + name))
            for name in sorted(names):
                child = path + "/" + name
                s = os.stat(name, dir_fd=fd, follow_symlinks=False)
                if stat.S_ISLNK(s.st_mode):
                    fail("Symlink refused: " + repr(child))
                elif child in archival:
                    # Authenticate only the directory's safety metadata. Do not
                    # enumerate, hash, import, execute or claim its contents.
                    archived_fd = open_safe(child, directory=True)
                    try:
                        current = os.fstat(archived_fd)
                        require((s.st_dev, s.st_ino) == (current.st_dev, current.st_ino),
                                "Archival directory changed during verification: " + repr(child))
                        safe_meta(current, child, directory=True)
                    finally:
                        os.close(archived_fd)
                    print("[ARCHIVAL] Preserved; contents UNAUTHENTICATED; not traversed:", child)
                elif child in dirs:
                    walk(child)
                elif child in expected:
                    safe_meta(s, child)
                else:
                    fail("Unauthenticated entry/subtree: " + repr(child)
                         + " (not covered completely by the pinned file inventory)")
            require(names == set(os.listdir(fd)),
                    "Directory changed while enumerating: " + repr(path))
        finally:
            os.close(fd)
    walk(root)

def git(*args):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null",
               GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0", LC_ALL="C")
    command = ["git", "--no-optional-locks", "-C", REPO,
               "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false",
               "-c", "core.quotePath=false", *args]
    p = subprocess.run(command, env=env, stdout=subprocess.PIPE,
                       stderr=subprocess.PIPE, timeout=30)
    require(p.returncode == 0, "Read-only Git command failed: " + args[0])
    return p.stdout.decode()

def frozen_git(a):
    require(git("rev-parse", "--show-toplevel").strip() == REPO, "Wrong Git worktree")
    require(git("branch", "--show-current").strip() == BRANCH, "Wrong branch")
    require(git("rev-parse", "HEAD").strip() == HEAD, "Wrong HEAD")
    require(not git("diff", "--cached", "--name-only"), "Git index is not empty")
    require(git("status", "--porcelain=v1", "-uall") == a["status"],
            "Working-tree status differs from the frozen 38-file snapshot")

def main():
    require(UID == os.geteuid() == 1000, "Use the original ordinary Fedora user; no sudo/root")
    require(sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode,
            "Use python3 -I -S -B to prevent local/PYTHONPATH/site imports and bytecode writes")
    print("[INFO] Read-only verification only; no preparation or collector invocation.")
    print("[INFO] Four exact archival subtrees are outside content authentication; all other entries remain checked.")
    authenticated_inputs = {}
    for path, (digest, size, mode) in INPUTS.items():
        try:
            authenticated_inputs[path] = verified(path, digest, size, mode)
            print("[OK] Required input:", path, "mode", oct(mode))
        except Exception as e:
            fail(str(e))

    for root, (name, digest, size, count) in ROOTS.items():
        try:
            path = root + "/" + name
            m = json.loads(verified(path, digest, size))
            records = m["files"]
            require(isinstance(records, list) and len(records) == count,
                    "Manifest record count mismatch: " + root)
            paths = []
            file_check_start = len(errors)
            for entry in records:
                target = str(canonical(entry["path"]))
                require(target.startswith(root + "/"), "Manifest path outside its directory")
                require(target != path, "Self-referential manifest entry")
                require(target not in paths, "Duplicate manifest entry")
                paths.append(target)
                try:
                    verified(target, entry["sha256"], entry["bytes"])
                except Exception as e:
                    fail(str(e))
            allowed[root].update(paths)
            allowed[root].add(path)
            # Sidecars are derived from pinned hashes, never trusted as their own authority.
            if root in (R1, R3):
                sidecar = root + "/" + name.removesuffix(".json") + ".sha256"
                body = (digest + "  " + name + "\n").encode()
                verified(sidecar, hashlib.sha256(body).hexdigest(), len(body))
                allowed[root].add(sidecar)
            if len(errors) == file_check_start:
                print("[OK] Pinned manifest and", count, "artifact hashes/safe modes:", root)
            else:
                print("[INFO] Manifest authenticated; some artifact checks failed:", root)
        except Exception as e:
            fail(str(e))

    for root in ROOTS:
        try:
            fd = open_safe(root, directory=True)
            try:
                safe_meta(os.fstat(fd), root, directory=True, exact_mode=0o700)
                for name in ("capture-once.lock", "capture"):
                    try:
                        os.stat(name, dir_fd=fd, follow_symlinks=False)
                    except FileNotFoundError:
                        continue
                    raise ValueError("Existing capture/lock: " + repr(root + "/" + name))
            finally:
                os.close(fd)
            print("[OK] Directory ownership/mode and capture absence:", root)
            require(bool(allowed[root]), "No authenticated inventory for " + root)
            before = len(errors)
            inventory(root)
            if len(errors) == before:
                if any(str(P(p).parent) == root for p in ARCHIVAL_SUBTREES):
                    print("[OK] Scoped inventory: pinned artifacts plus explicitly unauthenticated archival subtrees:", root)
                else:
                    print("[OK] Complete directory inventory:", root)
        except Exception as e:
            fail(str(e))

    auth_path = R3 + "/source-authentication.json"
    if auth_path not in authenticated_inputs:
        fail("Cannot independently verify source: pinned source manifest unavailable")
    else:
        try:
            a = json.loads(authenticated_inputs[auth_path])
            require(a["protected_root"] == REPO and a["branch"] == BRANCH
                    and a["head"] == HEAD and a["index_empty"] is True,
                    "Source manifest identity mismatch")
            records = a["files"]
            require(len(records) == 38 and len({x["path"] for x in records}) == 38,
                    "Source manifest must contain exactly 38 distinct files")
            frozen_git(a)
            source_errors = len(errors)
            for entry in records:
                try:
                    rel = entry["path"]
                    require(isinstance(rel, str) and not rel.startswith("/")
                            and str(P(rel)) == rel and ".." not in P(rel).parts,
                            "Unsafe source-relative path")
                    require(entry["mode"] in ("100644", "100755"),
                            "Unsupported frozen source mode")
                    verified(REPO + "/" + rel, entry["sha256"], entry["bytes"],
                             int(entry["mode"][-3:], 8))
                except Exception as e:
                    fail(str(e))
            frozen_git(a)
            if len(errors) == source_errors:
                print("[OK] Frozen source: all 38 file hashes/modes, branch, HEAD, index and status")
        except Exception as e:
            fail(str(e))

    # Recheck the four inputs at the end; no collector/helper is imported or run.
    for path, (digest, size, mode) in INPUTS.items():
        try:
            verified(path, digest, size, mode)
        except Exception as e:
            fail("Final input check: " + str(e))

try:
    main()
except Exception as e:
    fail(str(e))
if errors:
    print("FAIL — SPECIFIC INTEGRITY CHECK FAILED")
    print("Refusal reasons:", len(errors),
          "— preserve all files; do not prepare or collect.")
    sys.exit(1)
print("PASS — NATIVE INPUTS AUTHENTICATED")
print("Scope: four required inputs, pinned manifest artifacts, collector directory and frozen source; archival contents remain unauthenticated.")
print("Point-in-time verification only. The 120-second capture is NOT authorized by this result.")
