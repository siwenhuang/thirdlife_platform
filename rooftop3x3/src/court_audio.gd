extends Node

# Short, original physical transients. Build once per session and reuse
# across matches. A render never waits for a sound or changes a game tick.
const RATE=22050
const PREF="user://court_feedback.cfg"
var muted=false
var clips=[]
var voices=[]
var channel=0
var bounce_lock=0.0
var hit_lock=0.0
var skid_lock=0.0

func _ready():
	var prefs=ConfigFile.new()
	if FileAccess.file_exists(PREF) and prefs.load(PREF)==OK:
		muted=prefs.get_value("court","mute",false)==true
	for i in 4:
		var voice=AudioStreamPlayer.new()
		add_child(voice)
		voices.append(voice)
		clips.append(make_clip(i))

func toggle():
	muted=not muted
	if muted:
		for v in voices: v.stop()
	var prefs=ConfigFile.new()
	prefs.set_value("court","mute",muted)
	prefs.save(PREF)

func make_clip(kind):
	var pcm=PackedByteArray()
	var noise=RandomNumberGenerator.new()
	noise.seed=472+kind
	var size=roundi(RATE*[0.21,0.16,0.13,0.095][kind])
	pcm.resize(size*2)
	var low=0.0
	for i in size:
		var t=i/float(RATE)
		var n=noise.randf_range(-1,1)
		low=lerpf(low,n,0.19)
		var sample=0.0
		match kind:
			0: # Ball shell, court resonance and a brief slap
				sample=0.48*sin(TAU*(122*t+0.31*(1-exp(-125*t))))*exp(-25*t)+0.24*sin(1370*t)*exp(-37*t)+0.52*n*exp(-168*t)
			1: # Shoulder contact
				sample=(0.55*sin(488*t)+1.1*low)*exp(-29*t)+0.29*n*exp(-75*t)
			2: # Rubber sole
				sample=(0.28*sin(TAU*(1040*t+1080*t*t)+0.34*sin(265*t))+0.32*(n-low))*sin(PI*i/size)*exp(-10*t)
			3: # Catch
				sample=(0.65*n+0.38*sin(1030*t))*exp(-55*t)
		var fade=minf(1.0,minf(i/12.0,(size-i)/120.0))
		pcm.encode_s16(i*2,roundi(clampf(sample*fade,-1,1)*30000))
	var wav=AudioStreamWAV.new()
	wav.format=AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate=RATE
	wav.data=pcm
	return wav

func play_clip(kind,db,pitch=1.0):
	if muted or voices.is_empty() or DisplayServer.get_name()=="headless": return
	var voice=voices[channel]
	channel=(channel+1)%voices.size()
	voice.stream=clips[kind]
	voice.volume_db=db
	voice.pitch_scale=pitch
	voice.play()

func update(g,avatars,dt,floor_hit,caught):
	hit_lock=maxf(0,hit_lock-dt)
	skid_lock=maxf(0,skid_lock-dt)
	bounce_lock=maxf(0,bounce_lock-dt)
	if muted or g.tick<=0 or g.phase in [g.Phase.RESET,g.Phase.FINAL]: return
	var local=avatars[g.active].pose
	if floor_hit and bounce_lock<=0:
		bounce_lock=0.099
		play_clip(0,-9 if g.active==g.owner else -15,0.98+0.11*g.rhythm.pace)
	if caught: play_clip(3,-9)
	if local.impact and hit_lock<=0:
		hit_lock=0.155
		var player=g.actors[g.active]
		var strength=clampf(player.impact.length(),0,1)
		play_clip(1,-14.0+9.0*strength,1.10-0.12*strength-0.035*player.role)
	elif local.slip and skid_lock<=0:
		skid_lock=0.19
		play_clip(2,-12,0.80)
	elif local.did_brake and skid_lock<=0:
		skid_lock=0.24
		play_clip(2,-18,0.91+0.16*g.rhythm.pace)
