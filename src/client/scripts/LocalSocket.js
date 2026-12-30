// src/client/scripts/LocalSocket.js

function createEmitter() {
  const listeners = new Map();

  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(fn);
    },
    off(event, fn) {
      const list = listeners.get(event);
      if (!list) return;
      listeners.set(
        event,
        list.filter((cb) => cb !== fn),
      );
    },
    dispatch(event, ...args) {
      listeners.get(event)?.forEach((cb) => cb(...args));
    },
  };
}

export function createLocalConnection(id = "local-player-1") {
  const clientBus = createEmitter();
  const serverBus = createEmitter();
  const ioBus = createEmitter();

  let onServerConnection = null;

  // What your client code (NetworkManager.js) interacts with
  const clientSocket = {
    id,
    connected: false,
    on: clientBus.on,
    off: clientBus.off,
    emit: (event, ...args) => {
      if (!clientSocket.connected) return;
      serverBus.dispatch(event, ...args);
    },
    connect() {
      if (this.connected) return;
      this.connected = true;
      if (onServerConnection) onServerConnection(serverSocket);
      clientBus.dispatch("connect");
    },
    disconnect() {
      if (!this.connected) return;
      this.connected = false;
      serverBus.dispatch("disconnect");
      clientBus.dispatch("disconnect");
    },
  };

  // What your server code receives as `socket` inside io.on("connection", (socket) => ...)
  const serverSocket = {
    id,
    connected: true,
    on: serverBus.on,
    off: serverBus.off,
    emit: (event, ...args) => clientBus.dispatch(event, ...args),
    broadcast: {
      emit: () => {}, // No other players in singleplayer
    },
  };

  // What your server code receives as `io`
  const mockIO = {
    on: (event, fn) => {
      ioBus.on(event, fn);
      if (event === "connection") {
        onServerConnection = fn;
      }
    },
    emit: (event, ...args) => clientBus.dispatch(event, ...args),
    to: () => ({
      emit: (event, ...args) => clientBus.dispatch(event, ...args),
    }),
  };

  return { clientSocket, mockIO };
}