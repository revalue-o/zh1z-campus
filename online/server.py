"""Single-room campus relay. Local development only."""
import asyncio
import json
import math
import os
import re
import secrets
import struct
import time
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from websockets.asyncio.server import serve, broadcast
from websockets.exceptions import ConnectionClosed

PORT = int(os.getenv("CAMPUS_PORT", "18785"))
ORIGINS = os.environ["CAMPUS_ORIGINS"].split()
LIMIT = 256
CHARACTER_CONFIG = json.loads((Path(__file__).resolve().parents[1] / "src/characters.json").read_text(encoding="utf-8"))
DEFAULT_CHARACTER = CHARACTER_CONFIG["default"]
CHARACTERS = frozenset(CHARACTER_CONFIG["choices"])
pitch = None
if os.environ.get("CAMPUS_FOOTBALL") == "1":
    from football import Pitch, STEP
    pitch = Pitch()
players = {}
peak = full_attempts = 0
# id, xyz in 2 cm units, yaw in milliradians, flags (air=1, laugh=2, wind-up=4, riding=8 plus air)
record = struct.Struct("<HhhhhB")

# Optional UTF-8 replacement list, one phrase per line. Never log chat text.
WORDS_PATH = Path(os.getenv("CAMPUS_WORDS", "local/words.txt"))
DEFAULT_WORDS = ["示例禁词", "testphrase"]


def chat_key(text):
    # Compare only. Keep accepted messages in the sender's original spelling.
    return "".join(c for c in unicodedata.normalize("NFKC", text).casefold()
                   if c.isalnum()).translate(str.maketrans("習評總書記", "习评总书记"))


def word_set(lines):
    return frozenset(key for line in lines if (key := chat_key(line.partition("#")[0])))


default_words = word_set(DEFAULT_WORDS)
chat_words = default_words


def reload_words():
    global chat_words
    try:
        words = word_set(WORDS_PATH.read_text(encoding="utf-8-sig").splitlines())
    except FileNotFoundError:
        chat_words = default_words
    except (OSError, UnicodeError):
        return  # Retain the last good list if the replacement cannot be read.
    else:
        if words:
            chat_words = words


def blocked_chat(text):
    key = chat_key(text)
    return any(word in key for word in chat_words)


@dataclass
class Player:
    uid: int
    name: str
    color: int
    addr: str
    kit: int = 0
    pose: tuple = ()
    moved: float = 0
    warped: float = 0
    edited: float = 0
    chatted: float = 0
    reacted: float = 0
    credit: float = 5
    received: float = 0
    pose_flags: bool = False
    football: bool = False
    kicked: float = -1
    character: str = DEFAULT_CHARACTER
    mount: str = "broom"


def encode(*items):
    return json.dumps(items, ensure_ascii=False, separators=(",", ":"))


def emit(packet, recipients=None):
    clients = list(players if recipients is None else recipients)
    # Drop stalled consumers instead of accumulating snapshots in memory.
    for c in clients:
        if c.transport.get_write_buffer_size() > 65536:
            c.transport.abort()
    broadcast([c for c in clients if not c.transport.is_closing()], packet)


conversations = None
if os.getenv("CAMPUS_PRIVATE") == "1":
    from conversations import Conversations
    conversations = Conversations(players, emit, encode, blocked_chat)


def roster():
    global peak
    peak = max(peak, len(players))
    # Older pages index an eight-colour palette. Keep their roster valid.
    outfits = {p.uid: p.kit for p in players.values() if p.kit}
    rows = [[p.uid, p.name, p.color] for p in players.values()]
    characters = {p.uid: p.character for p in players.values() if p.character != DEFAULT_CHARACTER}
    packet = ["list", rows, LIMIT]
    mounts = {p.uid: p.mount for p in players.values() if p.mount != "broom"}
    if outfits or characters or mounts:
        packet.append(outfits)
    if characters or mounts:
        packet.append(characters)
    if mounts:
        packet.append(mounts)
    emit(encode(*packet))


def sync_positions(seen, last):
    """Batch fully visible 20 m cells, using exact distances on the boundary."""
    radius = 85 * 50
    cells, pos, packets, changed = {}, {}, {}, set()
    for ws, p in players.items():
        if not p.pose:
            continue
        pos[ws] = p.pose[:3]
        packets[ws] = record.pack(p.uid, *p.pose)
        if last.get(ws) != p.pose:
            changed.add(ws)
        key = tuple(v // 1000 for v in pos[ws])
        cells.setdefault(key, []).append(ws)
    # V2.3 and earlier read any non-zero final byte as a jump. Strip the
    # extra bit once per changed snapshot for those clients only.
    legacy = {c: (packet[:-1] + bytes([packet[-1] & 1]) if packet[-1] & ~1 else packet)
              for c, packet in packets.items()}
    groups = []
    for members in cells.values():
        center = pos[members[0]]
        extent = max(math.dist(center, pos[c]) for c in members)
        groups.append((center, extent, members))
    for ws in seen.keys() - players.keys():
        del seen[ws]
    for center, extent, members in groups:
        common, boundary = set(), []
        for other, size, group in groups:
            d = math.dist(center, other)
            if d + extent + size <= radius:
                common.update(group)
            elif d - extent - size <= radius:
                boundary.extend(group)
        for ws in members:
            xyz = pos[ws]
            visible = common.copy()
            visible.update(c for c in boundary if math.dist(xyz, pos[c]) <= radius)
            visible.discard(ws)
            previous = seen.get(ws, set())
            send = visible - previous
            send.update(visible & changed)
            source = packets if players[ws].pose_flags else legacy
            delta = [source[c] for c in send]
            # Departures are handled by the roster. For clients still in the
            # room but beyond the draw distance, retire their last position.
            for c in previous - visible:
                if c in players:
                    delta.append(record.pack(players[c].uid, -32768, -32768, -32768, 0, 0))
            if delta:
                emit(b"".join(delta), [ws])
            seen[ws] = visible


def appearance(name, color, kit=None, *, me=None):
    # Legacy clients send a single palette index, with 8 and 9 for uniforms.
    if type(color) is not int:
        raise ValueError()
    if kit is None:
        color, kit = (0, color) if color >= 8 else (color, 0)
    if type(kit) is not int or kit not in (0, 8, 9):
        raise ValueError()
    return (*identity(name, color, me), kit)


def identity(name, color, me=None):
    if type(color) is not int or not 0 <= color < 8:
        raise ValueError()
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9_\u4e00-\u9fff]{1,14}", name):
        raise ValueError()
    used = {p.name.lower() for p in players.values() if p is not me}
    if name.lower() not in used and not blocked_chat(name):
        return name, color
    # Bound retries in case a custom rule matches the default prefix.
    for attempt in range(48):
        name = (f"zh1z_{secrets.randbelow(10000):04d}" if attempt < 32
                else secrets.token_hex(5))
        if name.lower() not in used and not blocked_chat(name):
            return name, color
    raise ValueError("No available nickname")


def refresh_moderation():
    previous = chat_words
    reload_words()
    if previous == chat_words:
        return
    changed = False
    for ws, p in list(players.items()):
        if blocked_chat(p.name):
            try:
                p.name, p.color = identity(p.name, p.color, p)
            except ValueError:
                asyncio.create_task(ws.close(1008))
            else:
                if conversations:
                    conversations.rename(ws)
                changed = True
    if changed:
        roster()


def move(p, args, now):
    if len(args) != 5 or any(type(i) is not int for i in args):
        raise ValueError()
    x, y, z, yaw, flags = args
    allowed = (0, 1, 2, 4, 5) if p.football else (0, 1, 2)
    if p.pose_flags:
        allowed += (9, 11)  # Riding requires air, may include voice, never kick.
    if max(abs(x), abs(z)) > 30000 or not -5000 <= y <= 10000 or abs(yaw) > 3142 or flags not in allowed:
        raise ValueError()
    if p.pose:
        # Allow jitter, sprinting and deliberate fast travel between landmarks.
        dt = min(1, now - p.moved)
        cost = math.dist(p.pose[:3], args[:3]) / 50
        budget = min(5, p.credit + 24 * dt)
        if cost > budget:
            if now - p.warped < 1:
                return
            p.warped = now
            p.credit = 5
        else:
            p.credit = budget - cost
    p.pose = tuple(args)
    p.moved = now


def read_message(raw):
    if not isinstance(raw, str):
        raise ValueError()
    data = json.loads(raw)
    if type(data) is not list or not data or not isinstance(data[0], str):
        raise ValueError()
    return data[0], data[1:]


async def handle(ws):
    global full_attempts
    try:
        if ws.request.path != "/campus/live":
            return await ws.close(1008)
        addr = ws.request.headers.get("X-Real-IP", ws.remote_address[0])
        op, args = read_message(await asyncio.wait_for(ws.recv(), 6))
        if op != "join" or len(args) != 2:
            raise ValueError()
        if len(players) >= LIMIT:
            full_attempts += 1
            return await ws.close(4013, "full")
        name, color, kit = appearance(*args)
        used = {p.uid for p in players.values()}
        uid = next(i for i in range(1, LIMIT+1) if i not in used)
        p = players[ws] = Player(uid, name, color, addr, kit=kit)
        features = ["football-v1"] if pitch else []
        if conversations:
            features.append("private-v1")
        emit(encode("self", uid, "pose-v2", "uniform-v1", "outfit-v2", *features, "broom-v1", "characters-v1", "mounts-v1", "ride-voice-v1", "gt-v1"), [ws])
        roster()
        tokens, stamp = 36, time.monotonic()
        p.received = stamp
        while True:
            op, args = read_message(await ws.recv())
            now = time.monotonic()
            p.received = now
            tokens, stamp = min(36, tokens + 18 * (now-stamp)) - 1, now
            if tokens < 0:
                return await ws.close(1008)
            if op in ("move", "pose"):
                p.pose_flags = op == "pose"
                old, moved = p.pose, p.moved
                move(p, args, now)
                if pitch and p.football and p.moved != moved:
                    pitch.push(p, old, now-moved)
            elif pitch and op == "football" and not args:
                p.football = True
            elif pitch and p.football and op == "kick":
                if pitch.kick(p, args, now):
                    emit(encode("strike", p.uid, args[2]), pitch.watchers - {ws})
                else:
                    emit(encode("miss"), [ws])
                    if pitch.nearby(p):
                        emit(pitch.snapshot(), [ws])
            elif op == "look" and len(args) in (2, 3, 4, 5):
                if now - p.edited < .15:
                    emit(encode("slow"), [ws])
                    roster()
                    continue
                character = args[3] if len(args) >= 4 else p.character
                mount = args[4] if len(args) == 5 else p.mount
                if mount not in ("broom", "peacock", "gt"):
                    raise ValueError()
                if not isinstance(character, str) or character not in CHARACTERS:
                    raise ValueError()
                p.name, p.color, p.kit = appearance(*args[:3], me=p)
                p.character = character
                p.mount = mount
                p.edited = now
                roster()
                if conversations:
                    conversations.rename(ws)
            elif op == "private" and conversations:
                conversations.handle(ws, args, now)
            elif op == "say" and len(args) == 2 and args[0] in ("all", "near") and isinstance(args[1], str):
                if now - p.chatted < 2:
                    emit(encode("slow"), [ws])
                    continue
                p.chatted = now
                msg = "".join(c for c in args[1] if not unicodedata.category(c).startswith("C")).strip()[:80]
                if msg and blocked_chat(msg):
                    emit(encode("say", uid, args[0], "【仅自己可见】消息含屏蔽词，未发送。"), [ws])
                elif msg:
                    emit(encode("say", uid, args[0], msg), [
                        c for c, q in players.items() if c == ws or args[0] == "all" or
                        (p.pose and q.pose and math.dist(p.pose[:3], q.pose[:3]) <= 1500)])
            elif op == "emote" and len(args) == 1 and type(args[0]) is int and 0 <= args[0] < 4:
                if now - p.reacted >= 1.5:
                    p.reacted = now
                    emit(encode("emote", uid, args[0]))
            elif op != "ping":
                raise ValueError()
    except (ValueError, asyncio.TimeoutError, ConnectionClosed):
        await ws.close(1008)
    finally:
        if players.pop(ws, None):
            if conversations:
                conversations.disconnect(ws, time.monotonic())
            if pitch:
                pitch.watchers.discard(ws)
                if not players:
                    pitch.reset()
            roster()


async def main():
    global peak, full_attempts
    seen = {}
    last = {}
    report_at = time.monotonic() + 60
    deny = Path(os.environ.get("CAMPUS_DENY", "local/deny.txt"))
    reload_words()
    async with serve(handle, "127.0.0.1", PORT, origins=ORIGINS, compression=None,
                     max_size=768, max_queue=8, ping_interval=15, ping_timeout=15,
                     close_timeout=2, open_timeout=6, backlog=256):
        tick = 0
        substep = 0
        deadline = time.monotonic()
        while True:
            # Account for time spent processing the previous batch without
            # replaying missed ticks after a long stall.
            deadline = max(deadline + (STEP if pitch else .1), time.monotonic())
            await asyncio.sleep(max(0, deadline - time.monotonic()))
            if pitch:
                pitch.step([players[ws] for ws in pitch.watchers if ws in players])
                substep = (substep + 1) % 3
                if substep:
                    continue
                pitch.publish(players, emit, encode)
            tick += 1
            if conversations and tick % 10 == 0:
                conversations.expire(time.monotonic())
            if time.monotonic() >= report_at:
                print(f"room online={len(players)} limit={LIMIT} peak={peak} full_attempts={full_attempts}", flush=True)
                peak, full_attempts = len(players), 0
                report_at = time.monotonic() + 60
            if tick % 10 == 0:
                now = time.monotonic()
                for ws, player in players.items():
                    if player.pose and player.pose[4] & 6 and now - player.moved > 5:
                        # Expire transient voice/wind-up only, keeping the mount.
                        player.pose = (*player.pose[:4], player.pose[4] & ~6)
                    if now - player.received >= 35 and not ws.transport.is_closing():
                        asyncio.create_task(ws.close(1008))
            if tick % 30 == 0:
                refresh_moderation()
            if tick % 30 == 0 and deny.is_file():
                blocked = set(deny.read_text().split())
                for c, p in list(players.items()):
                    if p.addr in blocked or p.name in blocked:
                        asyncio.create_task(c.close(4003, "blocked"))
            # WebSocket is ordered and reliable. New connections get the full
            # local set automatically; stationary rooms require no rebroadcast.
            current = {c: p.pose for c, p in players.items()}
            if current != last:
                sync_positions(seen, last)
                last = current


if __name__ == "__main__":
    asyncio.run(main())
