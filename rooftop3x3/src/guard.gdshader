shader_type spatial;
render_mode unshaded, cull_disabled;
uniform vec3 jersey : source_color = vec3(0.09,0.36,0.91);
uniform vec3 shorts : source_color = vec3(0.06,0.18,0.47);
uniform vec3 accent : source_color = vec3(0.32,1.0,0.87);
uniform vec3 hair : source_color = vec3(0.08,0.13,0.25);
uniform vec3 shoes : source_color = vec3(0.94,0.96,1.0);
uniform vec3 wrist : source_color = vec3(1.0,0.70,0.20);
uniform vec3 band : source_color = vec3(0.28,0.93,0.79);

void fragment() {
	int region=int(UV.x*8.0+0.5);
	vec3 tint=COLOR.rgb;
	if (OUTPUT_IS_SRGB) { tint=pow(tint,vec3(0.45455)); }
	if (region==1) { tint=jersey*(0.5+UV.y); }
	else if (region==2) { tint=shorts; }
	else if (region==3) { tint=accent; }
	else if (region==4) { tint=hair; }
	else if (region==5) { tint=shoes; }
	else if (region==6) { tint=wrist; }
	else if (region==7) { tint=band; }
	else if (region==8) { tint=mix(hair,vec3(0.58,0.72,0.96),0.23); }
	vec3 n=normalize(NORMAL);
	float l=dot(n,normalize(vec3(-0.54,0.81,0.51)));
	float f=0.64+0.25*smoothstep(-0.20,-0.07,l)+0.13*smoothstep(0.47,0.62,l);
	float edge=smoothstep(0.72,0.94,1.0-abs(n.z));
	float sheen=smoothstep(0.84,0.98,dot(n,normalize(vec3(-0.32,0.52,0.8))));
	float rim=smoothstep(0.60,0.94,1.0-abs(n.z))*max(0.0,n.y+0.28);
	vec3 cloth=tint*f*(1.0-0.33*edge);
	if (region==4 || region==8) { cloth+=sheen*vec3(0.055,0.082,0.118); }
	ALBEDO=cloth+vec3(0.19,0.17,0.14)*rim;
}
