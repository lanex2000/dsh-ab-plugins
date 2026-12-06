#![forbid(unsafe_code)]
use crate::{
    contract::*,
    store::{Store, now},
};
use cap_std::fs::Dir;
use ops_files::paths;
use ops_protocol as contract;
use ops_results::{self as results, store};
use serde_json::{Value, json};
const MAX_OPERATIONS: usize = 512;

pub fn run(root: &Dir, store: &Store, request: &Request) -> Result<Value> {
    let mut args: BatchArgs = serde_json::from_value(request.args.clone())?;
    if let Some(id) = &args.operations_ref {
        if !args.operations.is_empty() || args.action == "resume" {
            return Err(Failure::new(
                "INVALID_ARGUMENT",
                "operationsRef replaces operations and cannot alter resume",
            ));
        }
        args.operations = crate::results::referenced_items(store, request, id)?
            .into_iter()
            .map(serde_json::from_value)
            .collect::<std::result::Result<Vec<Operation>, _>>()?;
    }
    match args.action.as_str() {
        "plan" | "run" => {
            if args.id.is_some()
                || args.operations.is_empty()
                || args.operations.len() > MAX_OPERATIONS
                || args.protect.len() > 128
            {
                return Err(Failure::new(
                    "INVALID_ARGUMENT",
                    "Supply 1..512 operations and at most 128 protected paths, without an ID",
                ));
            }
            let protect: Vec<_> = args
                .protect
                .iter()
                .map(|p| paths::relative(p))
                .collect::<Result<_>>()?;
            for path in &protect {
                let (dir, leaf) = paths::parent(root, path)?;
                match dir.symlink_metadata(&leaf) {
                    Ok(metadata) if paths::is_link(&metadata) => {
                        return Err(Failure::new(
                            "PATH_RESTRICTED",
                            "Protect the real path, not a symlink/junction alias",
                        ));
                    }
                    Ok(_) => (),
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                    Err(e) => return Err(e.into()),
                }
            }
            let mut operations = Vec::new();
            let mut touched = Vec::new();
            for mut operation in args.operations {
                operation.path = paths::relative(&operation.path)?;
                operation.to = operation.to.map(|p| paths::relative(&p)).transpose()?;
                if (operation.op == Kind::Remove) != operation.to.is_none() {
                    return Err(Failure::new(
                        "INVALID_ARGUMENT",
                        "copy/move require to; remove forbids to",
                    ));
                }
                for path in std::iter::once(&operation.path).chain(operation.to.iter()) {
                    if protect.iter().any(|p| paths::overlaps(path, p))
                        || touched.iter().any(|p: &String| paths::overlaps(path, p))
                    {
                        return Err(Failure::new(
                            "PATH_RESTRICTED",
                            "Protected, overlapping, cyclic or dependent batch paths",
                        ));
                    }
                    touched.push(path.clone());
                }
                if let Some(dest) = &operation.to
                    && paths::exists(root, dest)?
                {
                    return Err(Failure::new(
                        "REVISION_CONFLICT",
                        "Destination already exists; no overwrites",
                    ));
                }
                operations.push(operation);
            }
            // Every item is fully preflighted before any audit/execution begins.
            // Both the source tree and the destination path are authorized; a refusal
            // lands before store.save and before any filesystem effect.
            let mut items = Vec::new();
            for operation in operations {
                paths::authorize_tree(root, &operation.path, request)?;
                if let Some(dest) = &operation.to {
                    paths::authorize_destination(root, dest, request)?;
                }
                let snap = paths::snapshot(root, &operation.path, operation.op)?;
                items.push(Item {
                    operation,
                    revision: snap.revision,
                    logical_bytes: snap.bytes,
                    entries: snap.entries,
                    state: State::Pending,
                    error: None,
                });
            }
            let id = request
                .job_id
                .clone()
                .unwrap_or_else(|| format!("j-{}", uuid::Uuid::new_v4()));
            Store::validate_id(&id)?;
            if !id.starts_with("j-") {
                return Err(Failure::new("INVALID_ARGUMENT", "Invalid job ID"));
            }
            match store.latest(&id) {
                Ok(_) => {
                    return Err(Failure::new(
                        "REVISION_CONFLICT",
                        "Job already exists; use resume",
                    ));
                }
                Err(e) if e.code == "NOT_FOUND" => (),
                Err(e) => return Err(e),
            }
            let mut job = Job {
                version: 1,
                id,
                root: request.root.clone(),
                root_identity: request.root_identity.clone(),
                scope: request.scope.clone(),
                created: now(),
                protect,
                items,
            };
            store.save(&job.id, &job)?;
            if args.action == "run" {
                execute(root, store, &mut job, request)?;
            }
            Ok(summary(&job))
        }
        "resume" => {
            if !args.operations.is_empty() || !args.protect.is_empty() {
                return Err(Failure::new(
                    "INVALID_ARGUMENT",
                    "Resume cannot change targets or protections",
                ));
            }
            let id = args
                .id
                .ok_or_else(|| Failure::new("INVALID_ARGUMENT", "Resume requires id"))?;
            let mut job: Job = store.read(&id)?;
            job.authorize(request)?;
            if job.id != id {
                return Err(Failure::new("POLICY_DENIED", "Manifest identity mismatch"));
            }
            validate_saved(&job)?;
            for item in &job.items {
                if item.state == State::Pending || item.state == State::Failed {
                    paths::authorize_tree(root, &item.operation.path, request)?;
                    if let Some(dest) = &item.operation.to {
                        paths::authorize_destination(root, dest, request)?;
                    }
                }
            }
            execute(root, store, &mut job, request)?;
            Ok(summary(&job))
        }
        _ => Err(Failure::new(
            "INVALID_ARGUMENT",
            "Expected plan, run or resume",
        )),
    }
}
fn validate_saved(job: &Job) -> Result<()> {
    if job.items.is_empty() || job.items.len() > MAX_OPERATIONS || job.protect.len() > 128 {
        return Err(Failure::new(
            "INVALID_ARGUMENT",
            "Invalid persisted job limits",
        ));
    }
    let protect: Vec<_> = job
        .protect
        .iter()
        .map(|p| paths::relative(p))
        .collect::<Result<_>>()?;
    let mut paths_seen: Vec<String> = Vec::new();
    for item in &job.items {
        let op = &item.operation;
        if (op.op == Kind::Remove) != op.to.is_none() {
            return Err(Failure::new(
                "INVALID_ARGUMENT",
                "Invalid persisted operation",
            ));
        }
        for raw in std::iter::once(&op.path).chain(op.to.iter()) {
            let p = paths::relative(raw)?;
            if protect.iter().any(|q| paths::overlaps(&p, q))
                || paths_seen.iter().any(|q| paths::overlaps(&p, q))
            {
                return Err(Failure::new(
                    "PATH_RESTRICTED",
                    "Invalid persisted protection or overlap",
                ));
            }
            paths_seen.push(p);
        }
    }
    Ok(())
}
fn postcondition(root: &Dir, item: &Item) -> Result<bool> {
    match item.operation.op {
        Kind::Remove => Ok(!paths::exists(root, &item.operation.path)?),
        Kind::Copy | Kind::Move => {
            let dest = item
                .operation
                .to
                .as_ref()
                .ok_or_else(|| Failure::new("INVALID_ARGUMENT", "Missing destination"))?;
            if !paths::exists(root, dest)? {
                return Ok(false);
            }
            let same = paths::snapshot(root, dest, Kind::Copy)?.revision == item.revision;
            Ok(same
                && (item.operation.op != Kind::Move || !paths::exists(root, &item.operation.path)?))
        }
    }
}
fn execute(root: &Dir, store: &Store, job: &mut Job, request: &Request) -> Result<()> {
    for index in 0..job.items.len() {
        let item = &job.items[index];
        if item.state == State::Completed {
            continue;
        }
        if item.state == State::Unknown {
            // An operation may have happened before cancellation / journal failure.
            // Verify only. No re-execution of unresolved partial effects.
            if postcondition(root, item).unwrap_or(false) {
                job.items[index].state = State::Completed;
                job.items[index].error = None;
                store.save(&job.id, job)?;
            }
            continue;
        }
        let op = item.operation.clone();
        let checked = (|| -> Result<()> {
            paths::relative(&op.path)?;
            for p in std::iter::once(&op.path).chain(op.to.iter()) {
                paths::relative(p)?;
                if job
                    .protect
                    .iter()
                    .any(|protected| paths::overlaps(p, protected))
                {
                    return Err(Failure::new("PATH_RESTRICTED", "Protected path"));
                }
            }
            paths::authorize_tree(root, &op.path, request)?;
            if let Some(dest) = &op.to {
                paths::authorize_destination(root, dest, request)?;
            }
            if paths::snapshot(root, &op.path, op.op)?.revision != item.revision {
                return Err(Failure::new(
                    "REVISION_CONFLICT",
                    "Source changed since preflight",
                ));
            }
            if op
                .to
                .as_ref()
                .is_some_and(|p| paths::exists(root, p).unwrap_or(true))
            {
                return Err(Failure::new(
                    "REVISION_CONFLICT",
                    "Destination exists or cannot be checked",
                ));
            }
            Ok(())
        })();
        if let Err(e) = checked {
            job.items[index].state = State::Failed;
            job.items[index].error = Some(e);
            store.save(&job.id, job)?;
            continue;
        }
        // Write-ahead unknown must be durable before the first filesystem effect.
        job.items[index].state = State::Unknown;
        job.items[index].error = Some(Failure::unknown(
            "Interrupted before settlement; verify postconditions",
        ));
        if let Err(e) = store.save(&job.id, job) {
            return Err(Failure::unknown(format!(
                "Write-ahead audit persistence failed before this item; prior items may have completed: {}",
                e.message
            )));
        }
        let effect = (|| -> Result<()> {
            match op.op {
                Kind::Remove => paths::remove(root, &op.path)?,
                Kind::Copy | Kind::Move => {
                    let to = op
                        .to
                        .as_ref()
                        .ok_or_else(|| Failure::new("INVALID_ARGUMENT", "Missing destination"))?;
                    paths::copy(root, &op.path, to)?;
                    if paths::snapshot(root, to, Kind::Copy)?.revision != job.items[index].revision
                    {
                        return Err(Failure::unknown("Copy verification failed"));
                    }
                    if op.op == Kind::Move {
                        if paths::snapshot(root, &op.path, Kind::Move)?.revision
                            != job.items[index].revision
                        {
                            return Err(Failure::unknown(
                                "Source changed during copy; both paths retained",
                            ));
                        }
                        paths::remove(root, &op.path)?;
                    }
                }
            }
            if !postcondition(root, &job.items[index])? {
                return Err(Failure::unknown("Postcondition failed"));
            }
            Ok(())
        })();
        match effect {
            Ok(()) => {
                job.items[index].state = State::Completed;
                job.items[index].error = None;
            }
            Err(e) => {
                job.items[index].error =
                    Some(Failure::unknown(format!("{}: {}", e.code, e.message)))
            }
        }
        if let Err(e) = store.save(&job.id, job) {
            let mut error = Failure::unknown(format!(
                "Operation may have completed but audit settlement failed: {}",
                e.message
            ));
            error.code = e.code;
            return Err(error);
        }
    }
    Ok(())
}
pub fn summary(job: &Job) -> Value {
    let count = |state| job.items.iter().filter(|i| i.state == state).count();
    let completed = count(State::Completed);
    let failed = count(State::Failed);
    let unknown = count(State::Unknown);
    json!({ "id": job.id, "status": if completed == job.items.len() { "completed" } else if unknown > 0 { "unknown" } else if failed > 0 { "partial_completion" } else { "planned" },
        "phase": if completed+failed+unknown == 0 { "preflight" } else { "settled" }, "done": completed, "total": job.items.len(), "failed": failed, "unknown": unknown,
        "logicalBytes": job.items.iter().map(|i| i.logical_bytes).sum::<u64>(), "byteSemantics": "logical_path_bytes_not_physical_reclaimed_space",
        "detailsRef": job.id, "complete": false, "omitted": job.items.len(),
        "nextAction": if unknown > 0 { "Resume verifies unknown items only; inspect unresolved manifest entries before manual repair." } else { "Use ops_result page with detailsRef for complete per-item data." } })
}

#[cfg(test)]
mod tests {
    use super::*;
    use cap_std::ambient_authority;
    use serde_json::json;

    /// One private fixture root under the canonical ambient temp directory.
    struct Fixture {
        root: std::path::PathBuf,
        dir: Option<Dir>,
    }

    impl Fixture {
        fn new(tag: &str) -> Self {
            let root = std::fs::canonicalize(std::env::temp_dir())
                .unwrap()
                .join(format!("dsh-ops-batch-{tag}-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir(&root).unwrap();
            let dir = Dir::open_ambient_dir(&root, ambient_authority()).unwrap();
            Self {
                root,
                dir: Some(dir),
            }
        }

        fn dir(&self) -> &Dir {
            self.dir.as_ref().unwrap()
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            // Windows refuses to remove a tree while the capability handle is open.
            self.dir.take();
            std::fs::remove_dir_all(&self.root).unwrap();
        }
    }

    fn open_store(fixture: &Fixture) -> Store {
        Store::open(fixture.dir(), false).unwrap()
    }

    fn make_request(fixture: &Fixture, args: Value) -> Request {
        serde_json::from_value(json!({
            "root": fixture.root.to_string_lossy(),
            "scope": "batch-source-preflight-tests",
            "tool": "batch",
            "deny_credential_names": true,
            "root_identity": "batch-test-root-identity",
            "args": args,
        }))
        .unwrap()
    }

    #[test]
    fn initial_plan_and_run_refuse_a_credential_destination_before_store_save() {
        let fixture = Fixture::new("credential-initial");
        std::fs::write(fixture.root.join("source.txt"), b"hello").unwrap();
        let store = open_store(&fixture);

        for action in ["plan", "run"] {
            let id = format!("j-{}", uuid::Uuid::new_v4());
            let mut request = make_request(
                &fixture,
                json!({
                    "action": action,
                    "operations": [{"op": "copy", "path": "source.txt", "to": ".env"}],
                }),
            );
            request.job_id = Some(id.clone());

            let error = run(fixture.dir(), &store, &request).unwrap_err();
            assert_eq!(error.code, "CREDENTIAL_DENIED");
            assert_eq!(&*error.effect_state, "none");
            assert!(
                matches!(store.latest(&id), Err(ref missing) if missing.code == "NOT_FOUND"),
                "a refused {action} preflight must not save a job record"
            );
            assert!(
                !fixture.root.join(".env").exists(),
                "a refused credential destination must not be created"
            );
            assert!(
                fixture.root.join("source.txt").is_file(),
                "the source remains untouched"
            );
        }
        drop(store);
    }

    #[test]
    fn resume_refuses_a_persisted_credential_destination_without_executing() {
        let fixture = Fixture::new("credential-resume");
        std::fs::write(fixture.root.join("source.txt"), b"hello").unwrap();
        let id = format!("j-{}", uuid::Uuid::new_v4());
        let request = make_request(
            &fixture,
            json!({
                "action": "resume",
                "id": id.clone(),
                "operations": [],
                "protect": [],
            }),
        );
        let store = open_store(&fixture);
        let job = Job {
            version: 1,
            id: id.clone(),
            root: request.root.clone(),
            root_identity: request.root_identity.clone(),
            scope: request.scope.clone(),
            created: now(),
            protect: Vec::new(),
            items: vec![Item {
                operation: Operation {
                    op: Kind::Copy,
                    path: "source.txt".into(),
                    to: Some(".env".into()),
                },
                revision: "0".into(),
                logical_bytes: 5,
                entries: 1,
                state: State::Pending,
                error: None,
            }],
        };
        store.save(&id, &job).unwrap();

        let error = run(fixture.dir(), &store, &request).unwrap_err();
        assert_eq!(error.code, "CREDENTIAL_DENIED");
        assert_eq!(&*error.effect_state, "none");
        let persisted: Job = store.read(&id).unwrap();
        assert_eq!(persisted.items[0].state, State::Pending);
        assert!(
            !fixture.root.join(".env").exists(),
            "resume must not create a refused destination"
        );
        assert!(
            fixture.root.join("source.txt").is_file(),
            "resume must not move or remove the source"
        );
        drop(store);
    }

    #[test]
    fn legitimate_copy_and_move_still_complete() {
        let fixture = Fixture::new("legitimate");
        std::fs::write(fixture.root.join("source.txt"), b"copy me").unwrap();
        std::fs::write(fixture.root.join("move-me.txt"), b"move me").unwrap();
        let id = format!("j-{}", uuid::Uuid::new_v4());
        let mut request = make_request(
            &fixture,
            json!({
                "action": "run",
                "operations": [
                    {"op": "copy", "path": "source.txt", "to": "copied.txt"},
                    {"op": "move", "path": "move-me.txt", "to": "moved.txt"},
                ],
            }),
        );
        request.job_id = Some(id.clone());
        let store = open_store(&fixture);

        let summary = run(fixture.dir(), &store, &request).unwrap();
        assert_eq!(summary["status"].as_str(), Some("completed"));
        assert_eq!(
            std::fs::read(fixture.root.join("copied.txt")).unwrap(),
            b"copy me".to_vec()
        );
        assert!(fixture.root.join("source.txt").is_file());
        assert_eq!(
            std::fs::read(fixture.root.join("moved.txt")).unwrap(),
            b"move me".to_vec()
        );
        assert!(!fixture.root.join("move-me.txt").exists());
        assert!(store.latest(&id).is_ok());
        drop(store);
    }
}
