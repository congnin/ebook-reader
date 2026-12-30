import test from "node:test";
import assert from "node:assert/strict";
import {publication,comparePublication,dateGroup,dateLabel,preview,thumbnail,categoryArt} from "./article-feed.mjs";
test("publication beats download date and unknown dates fall back",()=>{
 const a={id:"a",source:{published_at:"2026-12-18"},created_at:"2026-12-22"},b={id:"b",source:{published_at:"2026-12-21"},created_at:"2026-12-19"};
 assert.deepEqual([a,b].sort(comparePublication).map(x=>x.id),["b","a"]);
 assert.equal(publication({source:{published_at:"bad"},created_at:"2026-12-21"}).published,false);
 assert.match(dateLabel({created_at:"2026-12-21"}),/^Added/);
});
test("Vietnam calendar grouping handles UTC boundary and invalid dates",()=>{
 const now=Date.parse("2026-12-22T02:00:00Z");
 assert.match(dateGroup({source:{published_at:"2026-12-21T18:00:00Z"}},now),/^Today/);
 assert.match(dateGroup({created_at:"2026-12-21"},now),/^Yesterday/);
 assert.equal(dateGroup({created_at:"2026-02-30"},now),"Date unavailable");
});
test("legacy preview skips provenance and honors curated summary",()=>{
 const blocks=[{type:"paragraph",role:"provenance",en:"Source metadata"},{type:"paragraph",en:"A useful reading paragraph."}];
 assert.equal(preview({blocks}),"A useful reading paragraph.");
 assert.equal(preview({blocks,summary:{en:"Short overview"}}),"Short overview");
 assert.ok(preview({summary:{en:"Long reading ".repeat(100)}}).length<=171);
});
test("only credited HTTPS images or local category art",()=>{
 const good={url:"https://example.org/cover.png",credit:"Creator",rights:"CC BY"};
 assert.equal(thumbnail({thumbnail:good}).url,good.url);
 assert.equal(thumbnail({thumbnail:{...good,url:"javascript:alert(1)"}}),null);
 assert.equal(thumbnail({thumbnail:{url:good.url}}),null);
 assert.equal(thumbnail({blocks:[{type:"image",image:good}]}).url,good.url);
 assert.match(categoryArt("technology"),/^data:image\/svg\+xml,/);
 assert.notEqual(categoryArt("technology"),categoryArt("economics"));
});

test("topic-specific local covers vary, invalid styles use category fallback",()=>{
 assert.notEqual(categoryArt("technology","rocket"),categoryArt("technology","security"));
 assert.equal(categoryArt("technology","unrecognized"),categoryArt("technology"));
});

test("same-day saved articles use real save time rather than random IDs",()=>{
 const early={id:"a",created_at:"2026-12-30"},late={id:"z",created_at:"2026-12-30"};
 const a=Date.parse("2026-12-30T08:00:00+07:00"),b=Date.parse("2026-12-30T13:00:00+07:00");
 assert.ok(comparePublication(early,late,a,b)>0);
 assert.ok(comparePublication({...early,created_at:new Date(a).toISOString()},{...late,created_at:new Date(b).toISOString()})>0);
 assert.ok(comparePublication({...late,source:{published_at:"2026-12-29"}},early,b,a)>0);
 assert.ok(comparePublication(early,late,0,b)>0);
});
