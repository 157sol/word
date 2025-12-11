const socket = io();

const state = {
  meId: null,
  roomId: null,
  joinedRoom: false,
  game: null,
  voteRemaining: null,
  myVotes: {},
  chat: []
};

const $ = (id) => document.getElementById(id);

const screens = {
  join: $("screen-join"),
  lobby: $("screen-lobby"),
  writing: $("screen-writing"),
  voting: $("screen-voting"),
  results: $("screen-results")
};

const rightPanel = $("right-panel");

// join / lobby
const nicknameInput = $("nickname-input");
const roomCodeInput = $("room-code-input");
const createRoomBtn = $("create-room-btn");
const joinRoomBtn = $("join-room-btn");
const joinError = $("join-error");

const playerListEl = $("player-list");

const roomIdDisplay = $("room-id-display");
const hostSettings = $("host-settings");
const lobbyInfo = $("lobby-info");
const maxPlayersInput = $("max-players-input");
const maxRoundsInput = $("max-rounds-input");
const voteTimeInput = $("vote-time-input");
const wordCountInput = $("word-count-input");
const startGameBtn = $("start-game-btn");

// writing
const roundLabel = $("round-label");
const wordsDisplay = $("words-display");
const sentenceInput = $("sentence-input");
const sentenceError = $("sentence-error");
const submitSentenceBtn = $("submit-sentence-btn");
const writingStatus = $("writing-status");
const writingHostTip = $("writing-host-tip");
const startVotingBtn = $("start-voting-btn");

// voting
const wordsDisplayVote = $("words-display-vote");
const voteTimerValue = $("vote-timer-value");
const voteList = $("vote-list");
const submitVotesBtn = $("submit-votes-btn");
const voteStatus = $("vote-status");

// results
const rankingList = $("ranking-list");
const resetGameBtn = $("reset-game-btn");

// chat
const chatMessagesEl = $("chat-messages");
const chatInput = $("chat-input");
const chatSendBtn = $("chat-send-btn");

// scoreboard
const scoreboardEl = $("scoreboard");

// modal
const modalBackdrop = $("modal-backdrop");
const modalTitle = $("modal-title");
const modalMessage = $("modal-message");
const modalCloseBtn = $("modal-close-btn");

function showModal(title, message) {
  modalTitle.textContent = title;
  modalMessage.textContent = message;
  modalBackdrop.classList.remove("hidden");
}

function hideModal() {
  modalBackdrop.classList.add("hidden");
}

modalCloseBtn.addEventListener("click", hideModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) hideModal();
});

function showScreen(name) {
  Object.values(screens).forEach((el) => el.classList.add("hidden"));
  screens[name].classList.remove("hidden");
}

function getMe() {
  if (!state.game) return null;
  return state.game.players.find((p) => p.id === state.meId) || null;
}

function renderPlayers() {
  playerListEl.innerHTML = "";
  if (!state.game) return;

  state.game.players.forEach((p) => {
    const li = document.createElement("li");
    li.className = "player-item" + (p.id === state.meId ? " me" : "");

    const left = document.createElement("div");
    left.className = "player-main";

    const nameSpan = document.createElement("span");
    nameSpan.textContent = p.nickname;

    left.appendChild(nameSpan);

    if (p.isHost) {
      const hostBadge = document.createElement("span");
      hostBadge.className = "player-badge";
      hostBadge.textContent = "방장";
      left.appendChild(hostBadge);
    }

    if (p.submitted) {
      const submittedBadge = document.createElement("span");
      submittedBadge.className = "player-badge";
      submittedBadge.textContent = "제출완료";
      left.appendChild(submittedBadge);
    }

    const scoreSpan = document.createElement("span");
    scoreSpan.className = "player-score";
    scoreSpan.textContent = `${p.score}점`;

    li.appendChild(left);
    li.appendChild(scoreSpan);

    playerListEl.appendChild(li);
  });
}

function renderScoreboard() {
  scoreboardEl.innerHTML = "";
  if (!state.game) return;

  const sorted = [...state.game.players].sort((a, b) => b.score - a.score);
  sorted.forEach((p) => {
    const row = document.createElement("div");
    row.className = "score-row" + (p.id === state.meId ? " me" : "");
    row.innerHTML = `<span>${p.nickname}${
      p.id === state.meId ? " · 나" : ""
    }</span><span class="score-points">${p.score}점</span>`;
    scoreboardEl.appendChild(row);
  });
}

function renderChat() {
  chatMessagesEl.innerHTML = "";
  state.chat.forEach((msg) => {
    const div = document.createElement("div");
    div.className = "chat-msg";

    if (msg.system) {
      div.innerHTML = `<div class="chat-system">[시스템] ${msg.text}</div>`;
    } else {
      div.innerHTML = `<span class="chat-author">${msg.author}:</span> <span class="chat-body">${msg.text}</span>`;
    }
    chatMessagesEl.appendChild(div);
  });
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

function render() {
  renderPlayers();
  renderScoreboard();
  renderChat();

  const game = state.game;
  const me = getMe();

  if (!state.joinedRoom || !game || !me) {
    showScreen("join");
    rightPanel.classList.add("hidden");
    return;
  }

  rightPanel.classList.remove("hidden");

  // 방 코드 표시
  if (roomIdDisplay && game.roomId) {
    roomIdDisplay.textContent = game.roomId;
  }

  if (game.phase === "lobby") {
    showScreen("lobby");

    if (me.isHost) {
      hostSettings.classList.remove("hidden");
      maxPlayersInput.value = game.maxPlayers;
      maxRoundsInput.value = game.maxRounds;
      voteTimeInput.value = game.voteTimeSec;
      wordCountInput.value = game.wordCount;
    } else {
      hostSettings.classList.add("hidden");
    }

    lobbyInfo.innerHTML = `
      현재 방 코드: <b>${game.roomId}</b><br/>
      현재 인원: ${game.players.length} / ${game.maxPlayers}<br/>
      라운드 수: ${game.maxRounds} · 라운드당 단어 개수: ${game.wordCount}<br/>
      투표 시간: ${game.voteTimeSec}초<br/>
      <span style="color:#9ca3af;font-size:11px;">
        방장이 설정을 바꾸면 이 정보가 실시간으로 갱신돼요.
      </span>
    `;
  } else if (game.phase === "writing") {
    showScreen("writing");

    roundLabel.textContent = `${game.round} / ${game.maxRounds}`;
    wordsDisplay.textContent = game.currentWords.join(", ");

    const submittedCount = game.players.filter((p) => p.submitted).length;
    writingStatus.textContent = `제출자: ${submittedCount} / ${game.players.length}`;

    if (me.submitted) {
      submitSentenceBtn.disabled = true;
      sentenceInput.disabled = true;
      writingStatus.textContent += " · 내 문장 제출 완료";
    } else {
      submitSentenceBtn.disabled = false;
      sentenceInput.disabled = false;
    }

    if (me.isHost) {
      writingHostTip.classList.remove("hidden");
      if (submittedCount >= 2 && submittedCount === game.players.length) {
        startVotingBtn.disabled = false;
      } else {
        startVotingBtn.disabled = true;
      }
      startVotingBtn.classList.remove("hidden");
    } else {
      writingHostTip.classList.add("hidden");
      startVotingBtn.classList.add("hidden");
    }
  } else if (game.phase === "voting") {
    showScreen("voting");

    wordsDisplayVote.textContent = game.currentWords.join(", ");

    voteList.innerHTML = "";
    state.myVotes = state.myVotes || {};

    game.submissions.forEach((sub) => {
      const player = game.players.find((p) => p.id === sub.playerId);
      if (!player) return;

      const item = document.createElement("div");
      item.className = "vote-item";

      const header = document.createElement("div");
      header.className = "vote-item-header";

      const authorSpan = document.createElement("span");
      authorSpan.className = "vote-author";
      authorSpan.textContent = player.nickname;

      header.appendChild(authorSpan);
      item.appendChild(header);

      const sentenceP = document.createElement("p");
      sentenceP.className = "vote-sentence";
      sentenceP.textContent = sub.sentence;
      item.appendChild(sentenceP);

      const isMe = player.id === me.id;

      if (isMe) {
        const info = document.createElement("p");
        info.className = "tiny-hint";
        info.textContent = "자기 문장에는 투표할 수 없어요.";
        item.appendChild(info);
      } else {
        const row = document.createElement("div");
        row.className = "vote-score-select";

        const label = document.createElement("span");
        label.textContent = "점수:";

        const select = document.createElement("select");
        select.dataset.targetId = player.id;
        for (let i = 1; i <= 5; i++) {
          const opt = document.createElement("option");
          opt.value = String(i);
          opt.textContent = `${i}점`;
          select.appendChild(opt);
        }

        const key = player.id;
        if (state.myVotes[key]) {
          select.value = String(state.myVotes[key]);
        }

        select.addEventListener("change", () => {
          state.myVotes[key] = parseInt(select.value, 10);
        });

        row.appendChild(label);
        row.appendChild(select);

        const hintSpan = document.createElement("span");
        hintSpan.textContent =
          "1점(음~ 존나 구리다 Bro🤮) ~ 5점(음~ 존나 맛있다 Bro❤️)";
        row.appendChild(hintSpan);

        item.appendChild(row);
      }

      voteList.appendChild(item);
    });
  } else if (game.phase === "results") {
    showScreen("results");

    const sorted = [...game.players].sort((a, b) => b.score - a.score);
    rankingList.innerHTML = "";

    sorted.forEach((p, index) => {
      const div = document.createElement("div");
      div.className = "rank-item";

      const left = document.createElement("div");
      left.className = "rank-left";

      const medal = document.createElement("span");
      medal.className = "rank-medal";
      medal.textContent =
        index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : "⭐";

      const nameSpan = document.createElement("span");
      nameSpan.className = "rank-name";
      nameSpan.textContent = p.nickname;

      left.appendChild(medal);
      left.appendChild(nameSpan);

      const scoreSpan = document.createElement("span");
      scoreSpan.className = "rank-score";
      scoreSpan.textContent = `${p.score}점`;

      div.appendChild(left);
      div.appendChild(scoreSpan);

      rankingList.appendChild(div);
    });

    if (me.isHost) {
      resetGameBtn.disabled = false;
    } else {
      resetGameBtn.disabled = true;
    }
  }
}

// --------- 이벤트 바인딩 ---------

// 로비: 새 방 만들기
createRoomBtn.addEventListener("click", () => {
  const nickname = nicknameInput.value.trim();
  joinError.textContent = "";
  state.myVotes = {};
  state.chat = [];
  socket.emit("createRoom", { nickname });
});

// 로비: 기존 방 입장
joinRoomBtn.addEventListener("click", () => {
  const nickname = nicknameInput.value.trim();
  const roomId = roomCodeInput.value.trim().toUpperCase();
  joinError.textContent = "";
  state.myVotes = {};
  state.chat = [];
  socket.emit("joinRoom", { nickname, roomId });
});

nicknameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    createRoomBtn.click();
  }
});

// 설정 변경 (방장)
[maxPlayersInput, maxRoundsInput, voteTimeInput, wordCountInput].forEach(
  (input) => {
    input.addEventListener("change", () => {
      const me = getMe();
      if (!me || !me.isHost) return;
      socket.emit("updateSettings", {
        maxPlayers: maxPlayersInput.value,
        maxRounds: maxRoundsInput.value,
        voteTimeSec: voteTimeInput.value,
        wordCount: wordCountInput.value
      });
    });
  }
);

// 게임 시작
startGameBtn.addEventListener("click", () => {
  const me = getMe();
  if (!me || !me.isHost) return;
  sentenceInput.value = "";
  sentenceError.textContent = "";
  socket.emit("startGame");
});

// 문장 제출
submitSentenceBtn.addEventListener("click", () => {
  const text = sentenceInput.value;
  sentenceError.textContent = "";
  socket.emit("submitSentence", { sentence: text });
});

// 투표 시작
startVotingBtn.addEventListener("click", () => {
  const me = getMe();
  if (!me || !me.isHost) return;
  socket.emit("startVoting");
});

// 투표 제출
submitVotesBtn.addEventListener("click", () => {
  const me = getMe();
  if (!me) return;
  voteStatus.textContent = "투표를 전송했어요. 다른 사람들을 기다리는 중…";
  socket.emit("submitVotes", {
    scores: state.myVotes
  });
});

// 게임 리셋
resetGameBtn.addEventListener("click", () => {
  const me = getMe();
  if (!me || !me.isHost) return;
  socket.emit("resetGame");
});

// 채팅 보내기
function sendChat() {
  const text = chatInput.value.trim();
  if (!text) return;
  socket.emit("sendChat", { text });
  chatInput.value = "";
}

chatSendBtn.addEventListener("click", sendChat);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    sendChat();
  }
});

// --------- 소켓 수신 ---------

socket.on("connect", () => {
  state.meId = socket.id;
});

socket.on("roomJoined", ({ roomId }) => {
  state.roomId = roomId;
  state.joinedRoom = true;
});

socket.on("gameState", (game) => {
  state.game = game;
  if (game.roomId) {
    state.roomId = game.roomId;
  }
  render();
});

socket.on("voteTimer", ({ remaining }) => {
  state.voteRemaining = remaining;
  voteTimerValue.textContent = String(remaining);
});

socket.on("sentenceAccepted", () => {
  showModal("제출 완료", "조금만 기다려줘.");
  sentenceError.textContent = "";
});

socket.on("sentenceRejected", ({ message }) => {
  sentenceError.textContent = message;
});

socket.on("errorMessage", ({ message }) => {
  if (!state.joinedRoom) {
    joinError.textContent = message;
  } else {
    alert(message);
  }
});

socket.on("chatMessage", (msg) => {
  state.chat.push(msg);
  if (state.chat.length > 100) {
    state.chat.shift();
  }
  renderChat();
});

// PWA 서비스워커
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .catch((err) => console.error("SW registration failed", err));
  });
}
