//! Claude Code run by the app (SNKR-182): a session is a process without a terminal that talks in lines of JSON
//! (stream-json), and gets the tools the page gives it through a server of this app (MCP over HTTP, this computer only).
//! Nothing here knows the game: the page says what the session is told, which tools it has, and answers their calls.

use std::{
    collections::HashMap,
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicU32, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tiny_http::{Header, Method, Request, Response, Server};

use crate::job::Job;

/// The name of the server of the tools: Claude sees them as mcp__game__*
const SERVER: &str = "game";
/// The longest a tool may take: a shot shown, played and the balls come to rest, the players holding Claude back
const TOOL_TIME: Duration = Duration::from_secs(30 * 60);
/// The longest Claude Code may take to say which models it has
const MODELS_TIME: Duration = Duration::from_secs(30);
/// The longest call of a tool taken (bytes)
const MAX_BODY: u64 = 1 << 20;
/// How much of what the process complains about is kept for the page (characters)
const MAX_COMPLAINT: usize = 2000;

#[derive(Default)]
pub struct Claude {
    sessions: Mutex<HashMap<u32, Session>>,
    /// The calls of the tools the page has not answered yet, with their sessions
    calls: Mutex<HashMap<u32, (u32, mpsc::Sender<Answer>)>>,
    last: AtomicU32,
    /// The port of the server of the tools, once it runs
    port: Mutex<Option<u16>>,
}

struct Session {
    /// The secret part of the address of its tools
    token: String,
    tools: Vec<Value>,
    events: Channel<SessionEvent>,
    stdin: ChildStdin,
    /// Closed with the session or with the app: the process and those it started end
    _job: Option<Job>,
}

struct Answer {
    text: String,
    failed: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionOptions {
    /// Where Claude Code is; none: where it is usually installed
    program: Option<String>,
    model: Option<String>,
    effort: Option<String>,
    /// The cache is kept for 5 minutes, not for an hour as Claude Code does on a subscription
    short_cache: bool,
    instructions: String,
    /// As MCP has them: name, description, inputSchema
    tools: Vec<Value>,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SessionEvent {
    /// A line of JSON of the process
    Line { line: String },
    Tool { call: u32, name: String, arguments: Value },
    Exit { code: Option<i32>, complaint: String },
}

/// Why Claude Code cannot be run; the page says it in the language of the player
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Problem {
    NotInstalled,
    NoFile { path: String },
    NotClaude { path: String },
    Other { words: String },
}

impl From<String> for Problem {
    fn from(words: String) -> Self {
        Self::Other { words }
    }
}

/// The data is whole even when a thread that held the lock died
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn secret() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).map_err(|error| error.to_string())?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// Where Claude Code is: as given, else on the PATH, else where its installers put it
fn find_program(given: Option<&str>) -> Result<PathBuf, Problem> {
    if let Some(given) = given.map(str::trim).filter(|given| !given.is_empty()) {
        let path = PathBuf::from(given);
        // another program is not even started
        let named = path.file_stem().is_some_and(|name| name.to_string_lossy().to_lowercase().contains("claude"));
        return match (path.is_file(), named) {
            (true, true) => Ok(path),
            (true, false) => Err(Problem::NotClaude { path: given.to_owned() }),
            (false, _) => Err(Problem::NoFile { path: given.to_owned() }),
        };
    }
    let folders = std::env::var_os("PATH").map(|path| std::env::split_paths(&path).collect::<Vec<_>>()).unwrap_or_default();
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let npm = std::env::var_os("APPDATA").map(|folder| PathBuf::from(folder).join("npm"));
    folders
        .into_iter()
        .chain(home.map(|home| home.join(".local").join("bin")))
        .chain(npm)
        .flat_map(|folder| [folder.join("claude.exe"), folder.join("claude.cmd")])
        // is_file does not see the links of WinGet to a program of the Store
        .find(|path| fs::symlink_metadata(path).is_ok_and(|data| !data.is_dir()))
        .ok_or(Problem::NotInstalled)
}

/// No console window flashes on the screen
fn quiet(command: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

#[derive(Serialize)]
pub struct Installed {
    path: String,
    version: String,
}

/// Where Claude Code is and which version; an error says what is wrong
#[tauri::command(async)]
pub fn claude_find(program: Option<String>) -> Result<Installed, Problem> {
    let path = find_program(program.as_deref())?;
    let output = quiet(Command::new(&path).arg("--version").stdin(Stdio::null())).output().map_err(|error| format!("{}: {error}", path.display()))?;
    let version = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    if !output.status.success() || !version.contains("Claude Code") {
        return Err(Problem::NotClaude { path: path.display().to_string() });
    }
    Ok(Installed { path: path.display().to_string(), version: version.replace("(Claude Code)", "").trim().to_owned() })
}

#[derive(Serialize)]
pub struct Model {
    /// As --model takes it
    value: String,
    name: String,
    description: String,
    /// Not on the first list Claude Code shows
    more: bool,
}

/// The models Claude Code has for the account of the player. Its answer has the account too: that stays here.
#[tauri::command(async)]
pub fn claude_models(app: AppHandle, program: Option<String>) -> Result<Vec<Model>, Problem> {
    let program = find_program(program.as_deref())?;
    let folder = app.path().app_cache_dir().map_err(|error| error.to_string())?.join("sessions");
    fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let mut command = Command::new(&program);
    command
        .args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"])
        .args(["--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence"])
        .current_dir(&folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    let mut child = quiet(&mut command).spawn().map_err(|error| format!("{}: {error}", program.display()))?;
    let job = Job::of(&child);
    let (mut stdin, stdout) = child.stdin.take().zip(child.stdout.take()).ok_or_else(|| "no pipes to the process".to_owned())?;
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        let answer = BufReader::new(stdout)
            .lines()
            .map_while(Result::ok)
            .filter_map(|line| serde_json::from_str::<Value>(&line).ok())
            .find(|message| message["type"] == "control_response");
        let _ = sender.send(answer);
    });
    let question = json!({ "type": "control_request", "request_id": "models", "request": { "subtype": "initialize" } });
    let asked = writeln!(stdin, "{question}");
    let answer = asked.ok().and_then(|()| receiver.recv_timeout(MODELS_TIME).ok()).flatten();
    let _ = child.kill();
    drop(job);
    let _ = child.wait();
    let answer = answer.ok_or_else(|| "Claude Code does not tell its models".to_owned())?;
    let text = |value: &Value| value.as_str().unwrap_or_default().to_owned();
    let models = answer["response"]["response"]["models"].as_array().cloned().unwrap_or_default();
    Ok(models
        .iter()
        .filter(|model| model["value"].is_string())
        .map(|model| Model { value: text(&model["value"]), name: text(&model["displayName"]), description: text(&model["description"]), more: model["overflow"] == true })
        .collect())
}

/// Starts a session; the events come through the channel, the last one is the exit
#[tauri::command(async)]
pub fn claude_start(app: AppHandle, claude: State<'_, Arc<Claude>>, options: SessionOptions, events: Channel<SessionEvent>) -> Result<u32, Problem> {
    let claude = Arc::clone(&claude);
    let program = find_program(options.program.as_deref())?;
    let id = claude.last.fetch_add(1, Ordering::Relaxed) + 1;
    let token = secret()?;
    let port = claude.serve()?;

    // a folder of its own, empty: Claude Code finds no instructions of any project there
    let folder = app.path().app_cache_dir().map_err(|error| error.to_string())?.join("sessions").join(&token);
    fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let started = start_process(&program, &options, &folder, &token, port).and_then(|mut child| {
        let pipes = child.stdin.take().zip(child.stdout.take()).zip(child.stderr.take());
        let ((stdin, stdout), stderr) = pipes.ok_or("no pipes to the process")?;
        Ok((child, stdin, stdout, stderr))
    });
    let (child, stdin, stdout, stderr) = started.inspect_err(|_| drop(fs::remove_dir_all(&folder)))?;

    let job = Job::of(&child);
    lock(&claude.sessions).insert(id, Session { token, tools: options.tools, events: events.clone(), stdin, _job: job });

    let complaint = thread::spawn(move || last_words(stderr));
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok).filter(|line| !line.is_empty()) {
            let _ = events.send(SessionEvent::Line { line });
        }
        let code = wait(child);
        claude.forget(id);
        let _ = fs::remove_dir_all(&folder);
        let _ = events.send(SessionEvent::Exit { code, complaint: complaint.join().unwrap_or_default() });
    });
    Ok(id)
}

fn start_process(program: &Path, options: &SessionOptions, folder: &Path, token: &str, port: u16) -> Result<Child, String> {
    let instructions = folder.join("instructions.txt");
    let tools = folder.join("tools.json");
    let server = json!({ "mcpServers": { SERVER: { "type": "http", "url": format!("http://127.0.0.1:{port}/{token}") } } });
    fs::write(&instructions, &options.instructions).map_err(|error| error.to_string())?;
    fs::write(&tools, server.to_string()).map_err(|error| error.to_string())?;

    let mut command = Command::new(program);
    command
        .args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"])
        // nothing of the computer of the player: no built-in tools, no settings, no other servers
        .args(["--tools", "", "--setting-sources", "", "--strict-mcp-config", "--permission-mode", "dontAsk", "--no-session-persistence"])
        .arg("--mcp-config")
        .arg(&tools)
        .args(["--allowedTools", &format!("mcp__{SERVER}")])
        .arg("--system-prompt-file")
        .arg(&instructions);
    if let Some(model) = &options.model {
        command.args(["--model", model]);
    }
    if let Some(effort) = &options.effort {
        command.args(["--effort", effort]);
    }
    if options.short_cache {
        // Claude Code 2.1.242 or later; the older ones leave it as it is
        command.env("CLAUDE_CODE_PROMPT_CACHE_TTL", "5m");
    }
    command.env("MCP_TOOL_TIMEOUT", TOOL_TIME.as_millis().to_string()).current_dir(folder).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    quiet(&mut command).spawn().map_err(|error| format!("{}: {error}", program.display()))
}

fn wait(mut child: Child) -> Option<i32> {
    child.wait().ok().and_then(|status| status.code())
}

/// The end of what the process writes about its trouble
fn last_words(mut stderr: impl Read) -> String {
    let mut bytes = Vec::new();
    let _ = stderr.read_to_end(&mut bytes);
    let text = String::from_utf8_lossy(&bytes);
    let from = text.chars().count().saturating_sub(MAX_COMPLAINT);
    text.chars().skip(from).collect::<String>().trim().to_owned()
}

/// Gives the session a line of JSON
#[tauri::command(async)]
pub fn claude_write(claude: State<'_, Arc<Claude>>, session: u32, line: String) -> Result<(), String> {
    let mut sessions = lock(&claude.sessions);
    let stdin = &mut sessions.get_mut(&session).ok_or("the session is over")?.stdin;
    stdin.write_all(line.replace('\n', " ").as_bytes()).and_then(|()| stdin.write_all(b"\n")).and_then(|()| stdin.flush()).map_err(|error| error.to_string())
}

/// What the page answers to a call of a tool; an answer to a call that is over is lost
#[tauri::command(async)]
pub fn claude_answer(claude: State<'_, Arc<Claude>>, call: u32, text: String, failed: bool) {
    if let Some((_, answer)) = lock(&claude.calls).remove(&call) {
        let _ = answer.send(Answer { text, failed });
    }
}

#[tauri::command(async)]
pub fn claude_stop(claude: State<'_, Arc<Claude>>, session: u32) {
    claude.forget(session);
}

/// The page starts anew: nobody hears the sessions of the one before
#[tauri::command(async)]
pub fn claude_stop_all(claude: State<'_, Arc<Claude>>) {
    let all: Vec<u32> = lock(&claude.sessions).keys().copied().collect();
    all.into_iter().for_each(|session| claude.forget(session));
}

impl Claude {
    /// Ends the session: its process and the calls that wait for an answer
    fn forget(&self, session: u32) {
        let gone = lock(&self.sessions).remove(&session);
        drop(gone);
        lock(&self.calls).retain(|_, (of, _)| *of != session);
    }

    /// Starts the server of the tools when it does not run yet; its port
    fn serve(self: &Arc<Self>) -> Result<u16, String> {
        let mut port = lock(&self.port);
        if let Some(port) = *port {
            return Ok(port);
        }
        let server = Server::http("127.0.0.1:0").map_err(|error| error.to_string())?;
        let here = server.server_addr().to_ip().ok_or("no address")?.port();
        let claude = Arc::clone(self);
        thread::spawn(move || {
            for request in server.incoming_requests() {
                let claude = Arc::clone(&claude);
                // a call waits for the balls to come to rest: not the others meanwhile
                thread::spawn(move || claude.handle(request));
            }
        });
        *port = Some(here);
        Ok(here)
    }

    fn handle(&self, mut request: Request) {
        // the token is the key: another program of this computer does not know it
        let token = request.url().trim_start_matches('/').to_owned();
        let session = lock(&self.sessions).iter().find(|(_, session)| session.token == token).map(|(id, _)| *id);
        let Some(session) = session else {
            let _ = request.respond(Response::empty(404));
            return;
        };
        if *request.method() != Method::Post {
            let _ = request.respond(Response::empty(405));
            return;
        }
        let mut body = String::new();
        let message = request.as_reader().take(MAX_BODY).read_to_string(&mut body).ok().and_then(|_| serde_json::from_str::<Value>(&body).ok());
        let Some(message) = message else {
            let _ = request.respond(Response::empty(400));
            return;
        };
        let Some(id) = message.get("id").filter(|id| !id.is_null()) else {
            // a notification
            let _ = request.respond(Response::empty(202));
            return;
        };
        let answer = match self.answer(session, message["method"].as_str().unwrap_or_default(), &message["params"]) {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
            Err((code, error)) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": error } }),
        };
        let response = Response::from_string(answer.to_string());
        let _ = match Header::from_bytes("Content-Type", "application/json") {
            Ok(header) => request.respond(response.with_header(header)),
            Err(()) => request.respond(response),
        };
    }

    fn answer(&self, session: u32, method: &str, params: &Value) -> Result<Value, (i32, String)> {
        match method {
            "initialize" => Ok(json!({
                "protocolVersion": params["protocolVersion"],
                "capabilities": { "tools": {} },
                "serverInfo": { "name": SERVER, "version": env!("CARGO_PKG_VERSION") },
            })),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": lock(&self.sessions).get(&session).map(|session| session.tools.clone()).unwrap_or_default() })),
            "tools/call" => self.call(session, params).map_err(|error| (-32000, error)),
            _ => Err((-32601, format!("no method {method}"))),
        }
    }

    /// Has the page run the tool and waits for what it says
    fn call(&self, session: u32, params: &Value) -> Result<Value, String> {
        let call = self.last.fetch_add(1, Ordering::Relaxed) + 1;
        let (sender, receiver) = mpsc::channel();
        lock(&self.calls).insert(call, (session, sender));
        let event = SessionEvent::Tool { call, name: params["name"].as_str().unwrap_or_default().to_owned(), arguments: params["arguments"].clone() };
        let events = lock(&self.sessions).get(&session).map(|session| session.events.clone()).ok_or("the session is over")?;
        events.send(event).map_err(|error| error.to_string())?;
        let answer = receiver.recv_timeout(TOOL_TIME).map_err(|_| "the game does not answer".to_owned());
        lock(&self.calls).remove(&call);
        let Answer { text, failed } = answer?;
        Ok(json!({ "content": [{ "type": "text", "text": text }], "isError": failed }))
    }
}
