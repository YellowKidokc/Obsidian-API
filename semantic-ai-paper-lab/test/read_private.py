"""Extract private Paper Lab JSON without loading or executing the page."""
import base64
import hashlib
from html.parser import HTMLParser
import json
import re
import sys
from pathlib import Path

class Blocks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.records = []
        self.capture = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and attrs.get("id") == "fpData":
            if attrs.get("type") != "application/json":
                raise ValueError("Unexpected block type")
            self.capture = True
            self.records.append("")

    def handle_data(self, data):
        if self.capture:
            self.records[-1] += data

    def handle_endtag(self, tag):
        if tag == "script":
            self.capture = False

def read(path):
    body = Path(path).read_bytes().decode("utf-8")
    match = re.search(r"\n<!-- PAPER-LAB-DATA v2 ([A-Za-z0-9+/=]+) -->\s*\Z", body)
    if match:
        record = json.loads(base64.b64decode(match[1], validate=True))
        if not body.startswith(record["source"] + "\n\n---\n"):
            raise ValueError("Prose mismatch")
    else:
        parser = Blocks()
        parser.feed(body)
        parser.close()
        if len(parser.records) != 1 or parser.capture:
            raise ValueError("Expected one closed JSON block")
        record = json.loads(parser.records[0])
    if record["schema"] != "paper-lab/2" or hashlib.sha256(record["source"].encode()).hexdigest() != record["sha256"]:
        raise ValueError("Unexpected format or digest")
    return record

if __name__ == "__main__":
    print(json.dumps(read(sys.argv[1]), ensure_ascii=False, indent=2))
