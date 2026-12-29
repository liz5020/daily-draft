(function(){
"use strict";
var BASE="/daily-draft/", ORIGIN="http://x/", enc=new TextEncoder(), dec=new TextDecoder();
var encKey, macKey, sheets={}, js=null, urls=[], turn=0;
function say(t){document.body.innerHTML="";var p=document.createElement("p");p.textContent=t;document.body.appendChild(p)}
function parts(){
  var h=location.hash.slice(1), i=h.indexOf("/");
  var k=i<0?h:h.slice(0,i), p=i<0?"":decodeURIComponent(h.slice(i+1));
  return {key:k, path:p||"index.html"};
}
function bytes(b64){
  var s=atob(b64.replace(/-/g,"+").replace(/_/g,"/"));
  return Uint8Array.from(s,function(c){return c.charCodeAt(0)});
}
function hkey(raw){return crypto.subtle.importKey("raw",raw,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])}
function sign(key,data){return crypto.subtle.sign("HMAC",key,data).then(function(b){return new Uint8Array(b)})}
function join(a,b){var o=new Uint8Array(a.length+b.length);o.set(a);o.set(b,a.length);return o}
async function setup(k){
  var master=await hkey(bytes(k));
  var e=await sign(master,enc.encode("enc")), m=await sign(master,enc.encode("mac"));
  encKey=await crypto.subtle.importKey("raw",e,{name:"AES-CBC"},false,["decrypt"]);
  macKey=await hkey(m);
}
async function load(path){
  var id=Array.from(await sign(macKey,enc.encode("name:"+path))).slice(0,16).map(function(x){return x.toString(16).padStart(2,"0")}).join("");
  var r=await fetch(BASE+"p/"+id+".bin",{cache:"no-cache"});
  if(!r.ok)throw new Error("missing");
  var b=new Uint8Array(await r.arrayBuffer()), body=b.subarray(0,b.length-32);
  var ok=await crypto.subtle.verify("HMAC",macKey,b.subarray(b.length-32),join(enc.encode(path),body));
  if(!ok)throw new Error("bad");
  return new Uint8Array(await crypto.subtle.decrypt({name:"AES-CBC",iv:body.subarray(0,16)},encKey,body.subarray(16)));
}
function resolve(href,path){
  var u=new URL(href,ORIGIN+path.split("/").map(encodeURIComponent).join("/"));
  if(u.origin+"/"!==ORIGIN)return null;
  return {path:decodeURIComponent(u.pathname.slice(1)), hash:u.hash};
}
async function show(){
  var me=++turn, at=parts();
  if(!at.key){say("這是私人頁面，需要用專屬連結打開。");return}
  try{
    await setup(at.key);
    if(js===null)js=dec.decode(await load("站台/theme.js"));
    var doc=new DOMParser().parseFromString(dec.decode(await load(at.path)),"text/html");
    if(me!==turn)return;
    var css="", local=[];
    doc.querySelectorAll("link[rel=stylesheet]").forEach(function(n){
      var t=resolve(n.getAttribute("href"),at.path);
      if(t){local.push(t.path);n.remove()}
    });
    for(var s of local){if(!sheets[s])sheets[s]=dec.decode(await load(s));css+=sheets[s]}
    if(me!==turn)return;
    doc.querySelectorAll("script").forEach(function(n){n.remove()});
    urls.forEach(URL.revokeObjectURL);urls=[];
    var head=document.head;
    head.querySelectorAll("style,link").forEach(function(n){n.remove()});
    doc.head.querySelectorAll("link").forEach(function(n){head.appendChild(document.importNode(n,true))});
    var st=document.createElement("style");st.textContent=css;head.appendChild(st);
    document.title=doc.title;
    doc.body.querySelectorAll("img[src]").forEach(function(img){
      var t=resolve(img.getAttribute("src"),at.path);
      if(t){img.removeAttribute("src");img.setAttribute("data-src",t.path)}
    });
    doc.body.querySelectorAll("a[href]").forEach(function(a){
      var href=a.getAttribute("href");
      if(href.charAt(0)==="#"){a.setAttribute("data-anchor",href.slice(1));a.setAttribute("href","#"+at.key+"/"+encodeURI(at.path));return}
      var t=resolve(href,at.path);
      if(t)a.setAttribute("href","#"+at.key+"/"+encodeURI(t.path));
    });
    document.body.innerHTML=doc.body.innerHTML;
    window.scrollTo(0,0);
    new Function(js)();
    document.body.querySelectorAll("img[data-src]").forEach(function(img){
      load(img.getAttribute("data-src")).then(function(data){
        var u=URL.createObjectURL(new Blob([data],{type:"image/jpeg"}));urls.push(u);img.src=u;
      }).catch(function(){});
    });
  }catch(x){
    if(me===turn)say("打不開：連結不完整、鑰匙已更換，或沒有這一頁。");
  }
}
document.addEventListener("click",function(ev){
  var a=ev.target.closest&&ev.target.closest("a[data-anchor]");
  if(!a)return;
  ev.preventDefault();
  var t=document.getElementById(a.getAttribute("data-anchor"));
  if(t)t.scrollIntoView();
});
window.addEventListener("hashchange",show);
show();
})();
