//! The training of the player for Claude in a conversation (SNKR-233): while the player lets it in, a server of this app
//! (this computer only) passes the commands on to the page and its answers back. Where it is and its secret are in a file
//! in the folder of the app, scripts/claude-training.mjs reads it. What the commands are only the page knows.

use std::{
    collections::HashMap,
    fs,
    io::Read,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU32, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tiny_http::{Header, Method, Request, Response, Server};

use crate::claude::{lock, secret};

/// The longest a command may take: a shot shown, played and the balls come to rest
const COMMAND_TIME: Duration = Duration::from_secs(120);
/// The longest command taken (bytes)
const MAX_BODY: u64 = 1 << 20;

#[derive(Default)]
pub struct Training {
    /// None: the player does not let Claude in
    open: Mutex<Option<Open>>,
    /// The commands the page has not answered yet
    calls: Mutex<HashMap<u32, mpsc::Sender<String>>>,
    last: AtomicU32,
    /// The port of the server, once it runs
    port: Mutex<Option<u16>>,
}

struct Open {
    /// The secret part of the address
    token: String,
    commands: Channel<TrainingCommand>,
}

#[derive(Clone, Serialize)]
pub struct TrainingCommand {
    call: u32,
    command: Value,
}

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|error| error.to_string())?.join("training.json"))
}

/// Lets Claude in: the commands come through the channel
#[tauri::command(async)]
pub fn training_connect(app: AppHandle, training: State<'_, Arc<Training>>, commands: Channel<TrainingCommand>) -> Result<(), String> {
    let token = secret()?;
    let port = training.serve()?;
    let file = file(&app)?;
    file.parent().map_or(Ok(()), fs::create_dir_all).map_err(|error| error.to_string())?;
    // open first: whoever finds the file finds the server too
    *lock(&training.open) = Some(Open { token: token.clone(), commands });
    lock(&training.calls).clear();
    fs::write(&file, json!({ "port": port, "token": token }).to_string()).map_err(|error| error.to_string())
}

#[tauri::command(async)]
pub fn training_disconnect(app: AppHandle, training: State<'_, Arc<Training>>) -> Result<(), String> {
    *lock(&training.open) = None;
    lock(&training.calls).clear();
    let file = file(&app)?;
    if file.exists() { fs::remove_file(&file).map_err(|error| error.to_string()) } else { Ok(()) }
}

/// What the page answers to a command (JSON); an answer to one that is over is lost
#[tauri::command(async)]
pub fn training_answer(training: State<'_, Arc<Training>>, call: u32, answer: String) {
    if let Some(waiting) = lock(&training.calls).remove(&call) {
        let _ = waiting.send(answer);
    }
}

impl Training {
    /// Starts the server when it does not run yet; its port
    fn serve(self: &Arc<Self>) -> Result<u16, String> {
        let mut port = lock(&self.port);
        if let Some(port) = *port {
            return Ok(port);
        }
        let server = Server::http("127.0.0.1:0").map_err(|error| error.to_string())?;
        let here = server.server_addr().to_ip().ok_or("no address")?.port();
        let training = Arc::clone(self);
        thread::spawn(move || {
            for request in server.incoming_requests() {
                let training = Arc::clone(&training);
                // a shot waits for the balls to come to rest: not the others meanwhile
                thread::spawn(move || training.handle(request));
            }
        });
        *port = Some(here);
        Ok(here)
    }

    fn handle(&self, mut request: Request) {
        // the token is the key: another program of this computer does not know it, nor does a page in the browser
        let token = request.url().trim_start_matches('/').to_owned();
        let commands = lock(&self.open).as_ref().filter(|open| open.token == token).map(|open| open.commands.clone());
        let Some(commands) = commands else {
            let _ = request.respond(Response::empty(404));
            return;
        };
        if *request.method() != Method::Post {
            let _ = request.respond(Response::empty(405));
            return;
        }
        let mut body = String::new();
        let command = request.as_reader().take(MAX_BODY).read_to_string(&mut body).ok().and_then(|_| serde_json::from_str::<Value>(&body).ok());
        let Some(command) = command else {
            let _ = request.respond(Response::empty(400));
            return;
        };
        let answer = self.ask(&commands, command).unwrap_or_else(|error| json!({ "ok": false, "error": error }).to_string());
        let response = Response::from_string(answer);
        let _ = match Header::from_bytes("Content-Type", "application/json") {
            Ok(header) => request.respond(response.with_header(header)),
            Err(()) => request.respond(response),
        };
    }

    /// Has the page carry the command out and waits for what it says
    fn ask(&self, commands: &Channel<TrainingCommand>, command: Value) -> Result<String, String> {
        let call = self.last.fetch_add(1, Ordering::Relaxed) + 1;
        let (sender, receiver) = mpsc::channel();
        lock(&self.calls).insert(call, sender);
        commands.send(TrainingCommand { call, command }).map_err(|error| error.to_string())?;
        let answer = receiver.recv_timeout(COMMAND_TIME).map_err(|_| "the training does not answer".to_owned());
        lock(&self.calls).remove(&call);
        answer
    }
}
