// Only loaded by the local integration test child. No production configuration.
global.fetch=async()=>({ok:true,json:async()=>({results:[{categories:{sexual:false,violence:false,'violence/graphic':false,'harassment/threatening':false,'hate/threatening':false,'self-harm':false}}]})});
