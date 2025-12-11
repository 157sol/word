const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// 정적 파일(public 폴더) 서빙
app.use(express.static(path.join(__dirname, "public")));

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// ---------------- 게임 상태 ----------------

const game = {
  phase: "lobby", // lobby | writing | voting | results
  players: [], // { id, nickname, score, isHost, submitted }
  maxPlayers: 8,
  maxRounds: 3,
  voteTimeSec: 10,
  round: 0,
  currentWords: [], // ["사과","호랑이","딸기"]
  submissions: [], // { playerId, sentence }
  votesByPlayer: {}, // { [fromId]: { [toId]: score } }
  voteTimer: null,
  voteDeadline: null
};

function getPublicState() {
  return {
    phase: game.phase,
    players: game.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      score: p.score,
      isHost: p.isHost,
      submitted: !!p.submitted
    })),
    maxPlayers: game.maxPlayers,
    maxRounds: game.maxRounds,
    voteTimeSec: game.voteTimeSec,
    round: game.round,
    currentWords: game.currentWords,
    submissions:
      game.phase === "voting" || game.phase === "results"
        ? game.submissions.map((s) => ({
            playerId: s.playerId,
            sentence: s.sentence
          }))
        : [],
    voteEndsAt: game.voteDeadline
  };
}

function broadcastState() {
  io.emit("gameState", getPublicState());
}

function containsAllWords(sentence, words) {
  const s = sentence.trim();
  return words.every((w) => s.includes(w));
}

function isJustPermutation(sentence, words) {
  // 문장 안의 단어들을 공백 기준으로 잘라서
  // 제시어랑 "단어 목록"이 완전 똑같으면 (순서만 다르고)
  // -> 단순 나열로 판단해서 금지
  const cleanedTokens = sentence
    .replace(/[.,!?~"“”'(){}\[\]…]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (cleanedTokens.length !== words.length) return false;

  const norm = (arr) =>
    arr
      .slice()
      .map((x) => x.trim())
      .sort((a, b) => a.localeCompare(b));

  const a = norm(cleanedTokens);
  const b = norm(words);

  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function resetForNewGame() {
  game.phase = "lobby";
  game.round = 0;
  game.currentWords = [];
  game.submissions = [];
  game.votesByPlayer = {};
  game.voteDeadline = null;
  if (game.voteTimer) {
    clearInterval(game.voteTimer);
    game.voteTimer = null;
  }
  game.players.forEach((p) => {
    p.score = 0;
    p.submitted = false;
  });
}

// 투표 점수 집계
function finalizeVoting() {
  if (game.phase !== "voting") return;

  const playerIds = game.players.map((p) => p.id);
  const roundScores = {};
  playerIds.forEach((id) => (roundScores[id] = 0));

  playerIds.forEach((fromId) => {
    const map = game.votesByPlayer[fromId] || {};
    playerIds.forEach((toId) => {
      if (fromId === toId) return; // 자기 자신에게 투표 X
      let score = parseInt(map[toId], 10);
      if (!Number.isFinite(score) || score < 1 || score > 5) {
        score = 1; // 안 줬거나 이상하면 자동 1점
      }
      roundScores[toId] += score;
    });
  });

  game.players.forEach((p) => {
    p.score += roundScores[p.id] || 0;
    p.submitted = false;
  });

  game.submissions = [];
  game.votesByPlayer = {};
  game.voteDeadline = null;

  if (game.voteTimer) {
    clearInterval(game.voteTimer);
    game.voteTimer = null;
  }

  if (game.round >= game.maxRounds) {
    // 게임 끝
    game.phase = "results";
    broadcastState();
  } else {
    // 다음 라운드로
    game.round += 1;
    game.phase = "writing";
    broadcastState();
  }
}

// ---------------- 소켓 통신 ----------------

io.on("connection", (socket) => {
  console.log("A user connected", socket.id);

  // 처음 접속한 클라이언트에게 현재 상태 전송
  socket.emit("gameState", getPublicState());

  socket.on("joinGame", ({ nickname }) => {
    const name = String(nickname || "").trim();

    if (!name) {
      socket.emit("errorMessage", { message: "닉네임을 입력해줘." });
      return;
    }

    if (game.phase !== "lobby") {
      socket.emit("errorMessage", {
        message: "이미 게임이 진행 중이라 지금은 참가할 수 없어."
      });
      return;
    }

    if (game.players.length >= game.maxPlayers) {
      socket.emit("errorMessage", { message: "방 인원이 꽉 찼어." });
      return;
    }

    if (game.players.some((p) => p.nickname === name)) {
      socket.emit("errorMessage", {
        message: "이미 사용 중인 닉네임이야. 다른 걸 써줘."
      });
      return;
    }

    const isHost = game.players.length === 0;
    const player = {
      id: socket.id,
      nickname: name,
      score: 0,
      isHost,
      submitted: false
    };

    game.players.push(player);
    socket.join("main-room");
    broadcastState();
  });

  socket.on("updateSettings", ({ maxPlayers, maxRounds, voteTimeSec }) => {
    const me = game.players.find((p) => p.id === socket.id);
    if (!me || !me.isHost) return;
    if (game.phase !== "lobby") return;

    const mp = parseInt(maxPlayers, 10);
    const mr = parseInt(maxRounds, 10);
    const vt = parseInt(voteTimeSec, 10);

    if (Number.isFinite(mp) && mp >= 2 && mp <= 16) {
      game.maxPlayers = mp;
    }
    if (Number.isFinite(mr) && mr >= 1 && mr <= 20) {
      game.maxRounds = mr;
    }
    if (Number.isFinite(vt) && vt >= 5 && vt <= 120) {
      game.voteTimeSec = vt;
    }

    broadcastState();
  });

  socket.on("startGame", ({ wordsText }) => {
    const me = game.players.find((p) => p.id === socket.id);
    if (!me || !me.isHost) return;
    if (game.phase !== "lobby") return;

    if (game.players.length < 2) {
      socket.emit("errorMessage", {
        message: "최소 2명은 있어야 게임을 시작할 수 있어."
      });
      return;
    }

    const raw = String(wordsText || "").trim();
    const words = raw
      .split(",")
      .map((w) => w.trim())
      .filter((w) => w.length > 0);

    if (words.length === 0) {
      socket.emit("errorMessage", {
        message: "제시어(단어)를 쉼표로 구분해서 입력해줘."
      });
      return;
    }

    game.currentWords = words;
    game.round = 1;
    game.phase = "writing";
    game.submissions = [];
    game.votesByPlayer = {};
    game.voteDeadline = null;
    game.players.forEach((p) => {
      p.score = 0;
      p.submitted = false;
    });

    broadcastState();
  });

  socket.on("submitSentence", ({ sentence }) => {
    if (game.phase !== "writing") return;

    const me = game.players.find((p) => p.id === socket.id);
    if (!me) return;

    if (me.submitted) {
      socket.emit("sentenceRejected", {
        message: "이미 문장을 제출했어."
      });
      return;
    }

    const text = String(sentence || "").trim();
    if (!text) {
      socket.emit("sentenceRejected", {
        message: "빈 문장은 제출할 수 없어."
      });
      return;
    }

    if (!containsAllWords(text, game.currentWords)) {
      socket.emit("sentenceRejected", {
        message: "모든 제시어를 문장 안에 넣어야 해."
      });
      return;
    }

    if (isJustPermutation(text, game.currentWords)) {
      socket.emit("sentenceRejected", {
        message: "제시어만 순서만 바꿔 나열한 건 금지야."
      });
      return;
    }

    me.submitted = true;
    game.submissions.push({ playerId: me.id, sentence: text });

    socket.emit("sentenceAccepted");
    broadcastState();
  });

  socket.on("startVoting", () => {
    const me = game.players.find((p) => p.id === socket.id);
    if (!me || !me.isHost) return;
    if (game.phase !== "writing") return;

    if (game.submissions.length < 2) {
      socket.emit("errorMessage", {
        message: "최소 2명이 문장을 제출해야 투표를 시작할 수 있어."
      });
      return;
    }

    game.phase = "voting";
    game.votesByPlayer = {};
    game.voteDeadline = Date.now() + game.voteTimeSec * 1000;

    if (game.voteTimer) {
      clearInterval(game.voteTimer);
    }

    game.voteTimer = setInterval(() => {
      const remaining = Math.max(
        0,
        Math.round((game.voteDeadline - Date.now()) / 1000)
      );
      io.emit("voteTimer", { remaining });
      if (remaining <= 0) {
        clearInterval(game.voteTimer);
        game.voteTimer = null;
        finalizeVoting();
      }
    }, 1000);

    broadcastState();
  });

  socket.on("submitVotes", ({ scores }) => {
    if (game.phase !== "voting") return;

    const me = game.players.find((p) => p.id === socket.id);
    if (!me) return;

    if (game.votesByPlayer[me.id]) {
      socket.emit("errorMessage", {
        message: "이미 투표를 제출했어."
      });
      return;
    }

    const map = {};
    const allIds = game.players.map((p) => p.id);

    allIds.forEach((toId) => {
      if (toId === me.id) return; // 자기 자신 제외
      const raw = scores && scores[toId];
      let v = parseInt(raw, 10);
      if (!Number.isFinite(v) || v < 1 || v > 5) {
        v = 1; // 안 줬으면 자동 1점
      }
      map[toId] = v;
    });

    game.votesByPlayer[me.id] = map;

    // 모두 투표했으면 바로 집계
    const votersCount = Object.keys(game.votesByPlayer).length;
    if (votersCount === game.players.length) {
      finalizeVoting();
    } else {
      broadcastState();
    }
  });

  socket.on("resetGame", () => {
    const me = game.players.find((p) => p.id === socket.id);
    if (!me || !me.isHost) return;
    resetForNewGame();
    broadcastState();
  });

  socket.on("disconnect", () => {
    console.log("User disconnected", socket.id);

    const idx = game.players.findIndex((p) => p.id === socket.id);
    if (idx !== -1) {
      const wasHost = game.players[idx].isHost;
      game.players.splice(idx, 1);

      if (wasHost && game.players.length > 0) {
        game.players[0].isHost = true;
      }

      // 아무도 없으면 게임 전체 리셋
      if (game.players.length === 0) {
        resetForNewGame();
      }

      broadcastState();
    }
  });
});
