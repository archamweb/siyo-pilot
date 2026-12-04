(function (root) {
  'use strict';
  var ns='http://schemas.openxmlformats.org/';
  var rel=ns+'officeDocument/2006/relationships/';
  var te=new TextEncoder(), base64=/^[A-Za-z0-9+/]+={0,2}$/;
  function as(v){return v==null?'':String(v);}
  function esc(v){return as(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');}
  function filled(v){return as(v).trim()!=='';}
  function list(v){return Array.isArray(v)?v:[];}
  function run(s){return as(s).split(/\r\n|\r|\n/).map(function(line,i){return (i?'<w:br/>':'')+'<w:t xml:space="preserve">'+esc(line)+'</w:t>';}).join('');}
  function para(s,style){return '<w:p>'+(style?'<w:pPr><w:pStyle w:val="'+style+'"/></w:pPr>':'')+'<w:r>'+run(s)+'</w:r></w:p>';}
  function section(title,content){return content?para(title,'Heading1')+content:'';}
  function optional(v,sty){return filled(v)?para(v,sty):'';}
  function lines(v){return list(v).filter(filled).map(function(x){return para(x);}).join('');}
  function table(headers, keys, rows) {
    rows=list(rows).filter(function(row){return row&&keys.some(function(k){return filled(row[k]);});});
    if(!rows.length)return '';
    function cells(vals,header){
      return '<w:tr>'+(header?'<w:trPr><w:tblHeader/></w:trPr>':'')+vals.map(function(value){
        return '<w:tc><w:tcPr><w:tcW w:w="'+Math.floor(9000/keys.length)+'" w:type="dxa"/>'+(header?'<w:shd w:fill="EAF3F3"/>':'')+'</w:tcPr>'+para(filled(value)?value:'Non renseigné',header?'TableHeader':'TableCell')+'</w:tc>';
      }).join('')+'</w:tr>';
    }
    return '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders><w:bottom w:val="single" w:sz="4" w:color="CFDBDE"/><w:insideH w:val="single" w:sz="4" w:color="CFDBDE"/></w:tblBorders></w:tblPr><w:tblGrid>'+keys.map(function(){return '<w:gridCol w:w="'+Math.floor(9000/keys.length)+'"/>';}).join('')+'</w:tblGrid>'+cells(headers,true)+rows.map(function(row){return cells(keys.map(function(k){return row[k];}),false);}).join('')+'</w:tbl>';
  }
  var crcTable=new Uint32Array(256);
  for(var i=0;i<256;i++){var c=i;for(var b=0;b<8;b++)c=(c>>>1)^((c&1)?0xEDB88320:0);crcTable[i]=c>>>0;}
  function crc(a){var c=0xFFFFFFFF;for(var i=0;i<a.length;i++)c=(c>>>8)^crcTable[(c^a[i])&255];return (c^0xFFFFFFFF)>>>0;}
  function zip(entries){
    var locals=[], centrals=[], pos=0, total=0;
    entries.forEach(function(e){
      var name=te.encode(e[0]), data=typeof e[1]==='string'?te.encode(e[1]):e[1], check=crc(data);
      var l=new Uint8Array(30+name.length), ld=new DataView(l.buffer);
      ld.setUint32(0,0x04034b50,true);ld.setUint16(4,20,true);ld.setUint16(6,0x800,true);ld.setUint16(12,33,true);
      ld.setUint32(14,check,true);ld.setUint32(18,data.length,true);ld.setUint32(22,data.length,true);ld.setUint16(26,name.length,true);l.set(name,30);
      var d=new Uint8Array(46+name.length), dv=new DataView(d.buffer);
      dv.setUint32(0,0x02014b50,true);dv.setUint16(4,20,true);dv.setUint16(6,20,true);dv.setUint16(8,0x800,true);dv.setUint16(14,33,true);
      dv.setUint32(16,check,true);dv.setUint32(20,data.length,true);dv.setUint32(24,data.length,true);dv.setUint16(28,name.length,true);dv.setUint32(42,pos,true);d.set(name,46);
      locals.push(l,data);centrals.push(d);pos+=l.length+data.length;total+=d.length;
    });
    var end=new Uint8Array(22), v=new DataView(end.buffer);
    v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,total,true);v.setUint32(16,pos,true);
    var out=new Uint8Array(pos+total+22), offset=0;
    locals.concat(centrals,[end]).forEach(function(part){out.set(part,offset);offset+=part.length;});return out;
  }
  var xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  function relationship(id,type,target){return '<Relationship Id="'+id+'" Type="'+rel+type+'" Target="'+target+'"/>';}
  function relationships(s){return xml+'<Relationships xmlns="'+ns+'package/2006/relationships">'+s+'</Relationships>';}
  function dimension(bytes,ext){
    if(ext==='png'&&bytes.length>=24&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10&&bytes[12]===73&&bytes[13]===72&&bytes[14]===68&&bytes[15]===82){
      var d=new DataView(bytes.buffer);return [d.getUint32(16),d.getUint32(20)];
    }
    if(ext==='jpeg'&&bytes.length>4&&bytes[0]===255&&bytes[1]===216){
      for(var i=2;i+8<bytes.length;){
        if(bytes[i++]!==255)return null;
        while(bytes[i]===255)i++;
        var marker=bytes[i++];
        if(marker===218||marker===217)return null;
        if(marker===1||(marker>=208&&marker<=215))continue;
        var len=bytes[i]*256+bytes[i+1];if(len<2||i+len>bytes.length)return null;
        if([192,193,194,195,197,198,199,201,202,203,205,206,207].indexOf(marker)!==-1&&len>=8)return [bytes[i+5]*256+bytes[i+6],bytes[i+3]*256+bytes[i+4]];
        i+=len;
      }
    }
    return null;
  }
  function photo(dataUrl, budget){
    if(typeof dataUrl!=='string'||dataUrl.length>8*1024*1024)return null;
    var m=/^data:image\/(png|jpe?g);base64,([\s\S]+)$/i.exec(dataUrl);if(!m||!base64.test(m[2]))return null;
    try{
      var ext=m[1].toLowerCase()==='png'?'png':'jpeg', bin=root.atob(m[2]);if(bin.length>budget)return null;
      var bytes=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
      var dim=dimension(bytes,ext);if(!dim||!dim[0]||!dim[1]||dim[0]>30000||dim[1]>30000)return null;
      var scale=Math.min(1,590/dim[0],460/dim[1]);return {bytes:bytes,ext:ext,x:Math.max(1,Math.round(dim[0]*scale*9525)),y:Math.max(1,Math.round(dim[1]*scale*9525))};
    }catch(_){return null;}
  }
  function picture(img,id,caption){
    var cx=img.x,cy=img.y,name='Photo '+id, descr=esc(caption||name);
    return '<w:p><w:pPr><w:keepNext/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+id+'" name="'+name+'" descr="'+descr+'"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="'+ns+'drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="'+name+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPhoto'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'+para(caption||name,'Caption');
  }
  var styles=xml+'<w:styles xmlns:w="'+ns+'wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:lang w:val="fr-FR"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>'+
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120" w:line="278" w:lineRule="auto"/></w:pPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:color w:val="122D3E"/><w:sz w:val="48"/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="176966"/><w:sz w:val="29"/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="Caption"/><w:basedOn w:val="Normal"/><w:rPr><w:i/><w:color w:val="455C6A"/><w:sz w:val="19"/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="TableCell"><w:name w:val="Table Cell"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40" w:before="40"/></w:pPr><w:rPr><w:sz w:val="20"/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="TableHeader"><w:name w:val="Table Header"/><w:basedOn w:val="TableCell"/><w:rPr><w:b/><w:color w:val="122D3E"/></w:rPr></w:style></w:styles>';
  function build(model){
    var m=model||{}, files=[], docRel=relationship('rIdStyles','styles','styles.xml'), pics='',types={},budget=24*1024*1024;
    list(m.photos).forEach(function(p,i){
      var id=i+1, caption=as(p&&p.caption), img=i<40?photo(p&&p.dataUrl,budget):null;
      if(!img){if(i<40)pics+=para((caption?caption+' : ':'')+'Photo non intégrée (absente, format non pris en charge ou taille excessive).','Caption');else if(i===40)pics+=para('Les photos suivantes ne sont pas intégrées (limite de 40).','Caption');return;}
      budget-=img.bytes.length;types[img.ext]=true;
      var filename='photo'+id+'.'+img.ext;files.push(['word/media/'+filename,img.bytes]);docRel+=relationship('rIdPhoto'+id,'image','media/'+filename);pics+=picture(img,id,caption);
    });
    var body=para(m.title||'Rapport hebdomadaire des travaux','Title')+optional(m.project,'Heading2')+optional(m.period,'Caption')+
      section('01. Synthèse des activités',optional(m.summary)+table(['Diamètre','Pose hebdomadaire','Cumul','Reste à poser','Objectif'],['diameter','weekly','total','remaining','target'],m.pose)+optional('Avancement global sur le linéaire objectif','Heading2')+optional(m.progress))+
      section('02. Tableau statistique des autres activités',table(['Diamètre','Activité','Semaine','Cumul','Objectif','Taux'],['diameter','activity','weekly','total','target','rate'],m.stats))+
      section('03. Activités réalisées',lines(m.activities))+
      section('04. Difficultés rencontrées',list(m.constraints).filter(function(x){return x&&(filled(x.title)||filled(x.text));}).map(function(x){return optional(x.title,'Heading2')+optional(x.text);}).join(''))+
      section('05. Actions recommandées',lines(m.actions))+section('06. Illustrations du chantier',pics)+section('07. Conclusion',optional(m.conclusion))+section('Notes',lines(m.notes));
    var doc=xml+'<w:document xmlns:w="'+ns+'wordprocessingml/2006/main" xmlns:r="'+rel.slice(0,-1)+'" xmlns:wp="'+ns+'drawingml/2006/wordprocessingDrawing" xmlns:a="'+ns+'drawingml/2006/main" xmlns:pic="'+ns+'drawingml/2006/picture"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1320" w:right="1400" w:bottom="1320" w:left="1400" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
    var typesXml=xml+'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
      Object.keys(types).map(function(ext){return '<Default Extension="'+ext+'" ContentType="image/'+ext+'"/>';}).join('')+
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
    return zip([['[Content_Types].xml',typesXml],['_rels/.rels',relationships(relationship('rIdDoc','officeDocument','word/document.xml'))],['word/document.xml',doc],['word/styles.xml',styles],['word/_rels/document.xml.rels',relationships(docRel)]].concat(files));
  }
  function download(model, filename){
    var bytes=build(model), blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}), a=root.document.createElement('a');
    var safe=(as(filename).trim()||'SIYO-Pilot-Rapport-hebdomadaire').replace(/[<>:"/\\|?*\x00-\x1F]/g,'-').slice(0,150);
    a.download=/\.docx$/i.test(safe)?safe:safe+'.docx';a.href=root.URL.createObjectURL(blob);
    root.document.body.appendChild(a);try{a.click();}finally{a.remove();root.setTimeout(function(){root.URL.revokeObjectURL(a.href);},1000);}
  }
  root.SiyoWeeklyWord={build:build,download:download};
})(typeof window!=='undefined'?window:globalThis);
