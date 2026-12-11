import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":Deno.env.get("VOC_APP_ORIGIN") ?? "https://voc-engine.vercel.app","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});

const allowedOrigin = Deno.env.get("VOC_APP_ORIGIN") ?? "https://voc-engine.vercel.app";
function originAllowed(req: Request) { const origin=req.headers.get("Origin"); return !origin || origin===allowedOrigin; }
async function consumeLimit(admin: any, key: string, max: number, seconds: number) {
 const {data,error}=await admin.rpc("consume_edge_rate_limit",{p_bucket_key:key,p_limit:max,p_window_seconds:seconds});
 if(error){console.error("Rate limiter unavailable");return null;} return data===true;
}

Deno.serve(async(req)=>{
 if(!originAllowed(req))return new Response("Forbidden",{status:403});
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const contentLength=Number(req.headers.get("content-length")||0);if(contentLength>16384)return json({error:"Request is too large."},413);
 const auth=req.headers.get("Authorization");if(!auth)return json({error:"Sign in first."},401);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const client=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:{user}}=await client.auth.getUser();if(!user)return json({error:"Session expired. Sign in again."},401);
 const admin=createClient(url,service);
 const rate=await consumeLimit(admin,`creative:${user.id}`,5,600);if(rate!==true)return json({error:rate===false?"Creative request limit reached. Try again in a few minutes.":"Service temporarily unavailable."},rate===false?429:503);
 const {data:profile}=await admin.from("profiles").select("plan").eq("id",user.id).maybeSingle();
 const founder=user.app_metadata?.role==="founder";
 if(!founder&&(!profile||!["echo","sonar"].includes(profile.plan)))return json({error:"This creative tool is available with Echo and Sonar."},403);
 const key=Deno.env.get("OPENAI_API_KEY");
 let body:any;try{body=await req.json()}catch{return json({error:"Invalid request."},400)}
 const prompt=String(body.prompt||"").trim();if(!prompt||prompt.length>1500)return json({error:"Enter a prompt between 1 and 1500 characters."},400);
 if(body.action==="lyrics"){
  if(!key)return json({error:"Lyrics AI is not configured. Add OPENAI_API_KEY to Supabase Edge Function secrets."},503);
  const response=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify({model:"gpt-4o-mini",temperature:0.85,max_tokens:1100,messages:[{role:"system",content:"You are VOC-Engine Lyrics Studio, an expert songwriting collaborator. Write original lyrics from the user's brief. Avoid copying existing songs or imitating living artists. Structure the result with title, verse, pre-chorus, chorus/hook, second verse and bridge where appropriate. Match the requested language, genre and mood. Provide fresh imagery, memorable phrasing and natural rhythm."},{role:"user",content:prompt}]})});
  const result=await response.json();if(!response.ok){console.error("Lyrics provider failed",response.status);return json({error:"Lyrics generation is temporarily unavailable."},502);}
  const text=String(result?.choices?.[0]?.message?.content||"").trim();if(!text)return json({error:"No lyrics were returned."},502);
  await admin.from("creative_assets").insert({user_id:user.id,kind:"lyrics",prompt,content:text});
  return json({result:text});
 }
 if(body.action==="cover"){
  const key=Deno.env.get("OPENAI_API_KEY");
  if(!key)return json({error:"Image generation is not configured yet. Add OPENAI_API_KEY to Supabase Edge Function secrets."},503);
  const style=String(body.style||"Dark cinematic").slice(0,80);
  const artist=String(body.artist||"").trim().slice(0,100);
  const projectTitle=String(body.projectTitle||"").trim().slice(0,100);
  const advisory=body.advisory===true;
  const artDirection=`Create original professional square 1:1 music cover artwork. Art direction: ${style}. Visual brief: ${prompt}. Artist: ${artist||"not specified"}. Release title: ${projectTitle||"not specified"}. Focus on a striking central visual, strong composition, cinematic lighting, rich detail and polished music-industry art direction. Do not add any text, lettering, logos, watermarks, borders or mockup frames; typography will be typeset in the app. ${advisory?"Leave a small clear dark area in the bottom-left corner for a parental advisory label.":""}`;
  const fullPrompt=artDirection.slice(0,4000);
  const requestKey=String(body.requestKey||"");
  if(requestKey.length<12||requestKey.length>100)return json({error:"Invalid generation request. Please retry."},400);
  const {data:reservation,error:reserveError}=await admin.rpc("reserve_image_generation",{p_user_id:user.id,p_request_key:requestKey,p_prompt:fullPrompt});
  if(reserveError){console.error("Image quota reservation failed",reserveError.message);return json({error:"Could not reserve an image generation. Please retry."},503);}
  if(!reservation?.allowed)return json({error:"You've used your 3 free images for today. Add image credits to keep creating.",quota:reservation},402);
  const jobId=reservation.job_id;
  let uploadedPath:string|null=null;
  try{
   const response=await fetch("https://api.openai.com/v1/images/generations",{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify({model:"gpt-image-2.6-flare",prompt:fullPrompt,n:1,size:"1024x1024",quality:"medium",output_format:"png"})});
   const result=await response.json().catch(()=>null);
   if(!response.ok){console.error("OpenAI image generation failed",response.status,result?.error?.code||"provider_error");throw new Error(response.status===429?"Image generation is temporarily rate-limited. Please try again.":response.status===401||response.status===403?"Image provider access is not enabled. Please contact support.":"Image generation failed. Please try again.");}
   const encoded=result?.data?.[0]?.b64_json;
   if(!encoded)throw new Error("The image provider returned no image.");
   const binary=Uint8Array.from(atob(encoded),(ch)=>ch.charCodeAt(0));
   if(binary.byteLength<1024)throw new Error("The image provider returned an incomplete image.");
   const path=`${user.id}/artwork/${crypto.randomUUID()}.png`;
   const {error:uploadError}=await admin.storage.from("voc-audio").upload(path,binary,{contentType:"image/png",upsert:false});
   if(uploadError)throw new Error("Artwork was generated but could not be saved. Please try again.");
   uploadedPath=path;
   const {data:signed,error:signedError}=await admin.storage.from("voc-audio").createSignedUrl(path,60*60*24*7);
   if(signedError||!signed?.signedUrl)throw new Error("Artwork was generated but its preview link could not be created.");
   const {error:assetError}=await admin.from("creative_assets").insert({user_id:user.id,kind:"cover",prompt:fullPrompt,storage_path:path});
   if(assetError)throw new Error("Artwork was generated but could not be saved to your library.");
   const {error:finishError}=await admin.rpc("finish_image_generation",{p_job_id:jobId,p_user_id:user.id,p_success:true,p_storage_path:path,p_model:"gpt-image-2.6-flare",p_usage:result.usage||{},p_error_code:null});
   if(finishError)throw new Error("Artwork saved, but usage could not be finalized. Please contact support.");
   const {data:wallet}=await admin.from("image_credit_wallets").select("balance").eq("user_id",user.id).maybeSingle();
   const {count:used}=await admin.from("image_generation_jobs").select("id",{count:"exact",head:true}).eq("user_id",user.id).in("status",["reserved","succeeded"]).gte("created_at",new Date(new Date().toLocaleString("en-US",{timeZone:"Africa/Lagos"})).toISOString());
   return json({imageUrl:signed.signedUrl,model:"gpt-image-2.6-flare",credits:wallet?.balance??0,freeUsed:reservation.free_used??null,freeLimit:3,billingSource:reservation.charged_from});
  }catch(error){
   if(uploadedPath)await admin.storage.from("voc-audio").remove([uploadedPath]);
   await admin.rpc("finish_image_generation",{p_job_id:jobId,p_user_id:user.id,p_success:false,p_storage_path:null,p_model:"gpt-image-2.6-flare",p_usage:null,p_error_code:"provider_or_storage_failure"});
   return json({error:error instanceof Error?error.message:"Image generation failed. Your credit has been refunded."},502);
  }
 }
 return json({error:"Unknown action. Use lyrics or cover."},400);
});