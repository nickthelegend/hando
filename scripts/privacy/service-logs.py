"""Run in the hosted Hando Compose directory. Emit counts, keeping log contents on the VPS."""
import datetime
import json
import re
import subprocess


def output(*args):
    return subprocess.check_output(args, text=True).strip()


container = output("docker", "compose", "ps", "-q", "api")
if not re.fullmatch(r"[0-9a-f]{12,64}", container):
    raise RuntimeError("Expected exactly one running Hando API container")
created = output("docker", "inspect", "-f", "{{.Created}}", container)
through = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
logs = subprocess.run(["docker", "logs", "--until", through, container],
                      capture_output=True, check=True)
lines = (logs.stdout.splitlines() + logs.stderr.splitlines())
ceiling = re.compile(rb"(?<!\d)(?:2[6-9]|3[0-9]|40)(?!\d)")
membership = re.compile(rb"\[\s*(?:true\s*,\s*true\s*,\s*false|1\s*,\s*1\s*,\s*0)\s*\]", re.I)
assert ceiling.search(b"price 35") and not ceiling.search(b"400")
assert membership.search(b"[true,true,false]") and membership.search(b"[1, 1, 0]")
print(json.dumps({
    "service": "blind-buyer/api",
    "containerId": container[:12],
    "created": created,
    "through": through,
    "retainedLines": len(lines),
    "possibleDecimalCeilingLines": sum(bool(ceiling.search(line)) for line in lines),
    "membershipSequenceLines": sum(bool(membership.search(line)) for line in lines),
    "source": "Docker stdout and stderr without Docker timestamps",
    "coverage": "Current Hando API container, published decimal range 26–40 and two text membership vectors"
}, indent=2, ensure_ascii=False))
