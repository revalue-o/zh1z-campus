"""Exercise a private local relay only. Never load-test the public room."""
import asyncio
import json
import os
import sys
import time
import subprocess
import struct
from pathlib import Path
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

origin = 'http://127.0.0.1:18776'
url = 'ws://127.0.0.1:18775/campus/live'


async def test():
    await asyncio.sleep(.8)
    try:
        async with connect(url, origin='https://invalid.example', proxy=None):
            raise AssertionError('Bad origin accepted')
    except InvalidStatus:
        pass
    connections = []
    # Regular runs use 30 clients. The service still accepts 256.
    capacity = 256
    full = '--capacity' in sys.argv
    limit, groups = (capacity, 8) if full else (30, 6)
    group_size = limit // groups
    counts = [0]*limit
    poses = [{} for _ in counts]
    flags = [{} for _ in counts]
    stamps, latency = {}, []
    chat = [[] for _ in counts]
    names = []
    async def reader(i, socket):
        async for data in socket:
            if isinstance(data, bytes):
                assert len(data) % 11 == 0
                counts[i] += len(data)
                if i in (0, 1, limit-1):
                    for uid, x, y, z, yaw, air in struct.iter_unpack('<HhhhhB', data):
                        assert uid != i+1
                        flags[i][uid]=air
                        if x == -32768:
                            poses[i].pop(uid, None)
                        else:
                            poses[i][uid] = (x,y,z)
                            if i==1 and uid==1 and x in stamps:
                                latency.append((time.monotonic()-stamps[x])*1000)
            else:
                msg = json.loads(data)
                if msg[0] == 'say':
                    chat[i].append(msg[-1])
                if i == 0 and msg[0] == 'list':
                    assert msg[2] == capacity
                    names[:] = [x[1] for x in msg[1]]
    readers = []
    try:
        for i in range(limit+int(full)):
            c = await connect(url, origin=origin, proxy=None)
            await c.send(json.dumps(['join', 'zh1z_0001', i%8]))
            if i == limit:
                try:
                    await c.recv()
                    raise AssertionError('unexpected admission above capacity')
                except ConnectionClosed as e:
                    assert e.rcvd.code == 4013
                break
            connections.append(c)
            readers.append(asyncio.create_task(reader(i,c)))
        def cpu():
            if sys.platform != 'linux':
                return None
            fields = Path(f'/proc/{p.pid}/stat').read_text().split()
            return (int(fields[13])+int(fields[14]))/os.sysconf('SC_CLK_TCK')
        for phase in range(2):
            start, baseline = time.monotonic(), cpu()
            stamps.clear()
            latency.clear()
            counts[:] = [0]*limit
            for step in range(120):
                x = step*9
                stamps[x] = time.monotonic()
                for i,c in enumerate(connections):
                    # First all in one plaza, then equal groups spaced 110 m apart.
                    z = i*(15 if full else 120) if phase==0 else (i//group_size%(groups//2)-2)*5500+i%group_size*23
                    dx = 5500 if phase and i>=limit//2 else 0
                    await c.send(json.dumps(['move', x+dx, 0, z, 40, step%2]))
                if step == 4 and not phase:
                    await connections[0].send('["say","near","nearby"]')
                    await connections[0].send('["say","all","limited"]')
                if step == 36 and phase:
                    await connections[0].send('["say","all","everyone"]')
                await asyncio.sleep(max(0,start+(step+1)*.1-time.monotonic()))
            await asyncio.sleep(.15)
            elapsed = time.monotonic()-start
            load = (cpu()-baseline)/elapsed if baseline is not None else None
            p95 = sorted(latency)[int(.95*len(latency))]
            print('groups',groups if phase else 1,'payload Mbps',round(sum(counts)*8/1e6/elapsed,3),
                  'samples',len(latency),'p95 ms',round(p95,1),'cpu cores',round(load,3) if load is not None else 'n/a',flush=True)
            if load is not None:
                assert load < .55
            assert len(latency) >= 92 and p95 < 200, (len(latency), p95)
            expected = (group_size if phase else limit)-1
            assert all(len(poses[i]) == expected for i in (0,1,limit-1))
            assert min(counts) > expected*11*90, min(counts)
            assert not any(r.done() for r in readers)
        # A lone returning client must receive stationary neighbors immediately.
        await connections[-1].send(json.dumps(['move', x, 0, -11000, 0, 0]))
        await asyncio.sleep(.35)
        assert 1 in poses[-1] and limit in poses[0] and limit-1 not in poses[-1]
        checkpoint = sum(counts)
        await asyncio.sleep(.4)
        assert sum(counts) == checkpoint
        # New clients see the laugh. A legacy viewer must see grounded, not jumping.
        await connections[1].send('["pose",1071,0,-10977,40,0]')
        await connections[0].send('["pose",1071,0,-11000,40,2]')
        await asyncio.sleep(.35)
        assert flags[1][1] == 2 and flags[-1][1] == 0
        # Riding uses the existing airborne bit for pre-pose clients.
        await connections[0].send('["pose",1071,70,-11000,40,9]')
        await asyncio.sleep(.35)
        assert flags[1][1] == 9 and flags[-1][1] == 1
        # A rider can laugh while moving. Stale laughter must leave them mounted.
        await connections[0].send('["pose",1081,80,-11000,40,11]')
        await asyncio.sleep(.35)
        assert flags[1][1] == 11 and flags[-1][1] == 1
        assert poses[1][1] == (1081,80,-11000)
        await asyncio.sleep(6.1)
        assert flags[1][1] == 9 and flags[-1][1] == 1
        await connections[0].send('["pose",1071,0,-11000,40,0]')
        await asyncio.sleep(.35)
        assert flags[1][1] == flags[-1][1] == 0
        assert len(set(names))==limit
        assert chat[1]==['nearby','everyone'] and chat[-1]==['everyone'],chat
        await connections[-1].close()
        async with connect(url, origin=origin, proxy=None) as replacement:
            await replacement.send('["join","replacement",2]')
            assert json.loads(await replacement.recv())[0] == 'self'
            packet = json.loads(await replacement.recv())
            assert packet[0] == 'list' and len(packet[1]) == limit and packet[2] == capacity
        print(f'PASS | {limit} clients, slot reuse, names, origin, proximity, re-entry, cooldown, chat, movement')
    finally:
        await asyncio.gather(*(c.close() for c in connections))
        await asyncio.gather(*readers)


if __name__ == '__main__':
    p = subprocess.Popen([sys.executable, '-B', os.path.join(os.path.dirname(__file__),'server.py')],
                         env=dict(os.environ,CAMPUS_PORT='18775',CAMPUS_ORIGINS=origin))
    try:
        asyncio.run(test())
    finally:
        p.terminate()
        p.wait()
