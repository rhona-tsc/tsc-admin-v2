import test from 'node:test';
import assert from 'node:assert/strict';
import {safeMediaUrl,submissionVideos,videoPreviewDetails,autoplayEmbedUrl} from './actSubmissionVideos.js';
const id='dQw4w9WgXcQ';
test('legacy fields and arrays are supported without duplicated videos or missing slots',()=>{
 const items=submissionVideos({videoLink1:' ',videoLink2:`https://youtu.be/${id}`,videoLinks:[`https://youtu.be/${id}`,{url:'https://vimeo.com/123456789'}]});
 assert.equal(items.length,2);assert.equal(items[0].label,'Video 1');assert.equal(items[1].label,'Video 2');
});
test('YouTube watch, shorts, live, short and privacy embed links all play inline',()=>{
 for(const url of [`https://youtu.be/${id}?si=abc`,`https://youtube.com/watch?v=${id}&t=10`,`https://m.youtube.com/shorts/${id}`,`https://youtube.com/live/${id}`,`https://www.youtube-nocookie.com/embed/${id}`]){
  assert.equal(videoPreviewDetails(url).embedUrl,`https://www.youtube-nocookie.com/embed/${id}`);
 }
 assert.equal(videoPreviewDetails('https://youtube.com/channel/example'),null);
});
test('Vimeo unlisted access hashes survive embedding and autoplay',()=>{
 for(const url of ['https://vimeo.com/123456789/abc123','https://player.vimeo.com/video/123456789?h=abc123']){
  const details=videoPreviewDetails(url);assert.equal(details.embedUrl,'https://player.vimeo.com/video/123456789?h=abc123');
  assert.equal(autoplayEmbedUrl(details.embedUrl),'https://player.vimeo.com/video/123456789?h=abc123&autoplay=1');
 }
});
test('direct media uses video playback while social links retain a safe original link',()=>{
 assert.equal(videoPreviewDetails('https://media.example.test/show.mp4?signature=abc').kind,'file');
 assert.equal(videoPreviewDetails('https://www.instagram.com/reel/abc/'),null);
 assert.equal(safeMediaUrl('https://www.instagram.com/reel/abc/'),'https://www.instagram.com/reel/abc/');
});
test('invalid and unsafe media links cannot become clickable scripts or unsafe embeds',()=>{
 for(const url of ['javascript:alert(1)','data:text/html,test','file:///private/test','https://user:password@example.test/video.mp4','bad link']){
  assert.equal(safeMediaUrl(url),'');assert.equal(videoPreviewDetails(url),null);
 }
 assert.equal(videoPreviewDetails(`https://youtube.com.evil.test/watch?v=${id}`),null);
 assert.deepEqual(submissionVideos({videoLink1:'javascript:alert(1)'}),[{url:'',label:'Video 1'}]);
});
