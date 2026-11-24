package api

import (
	"bytes"
	"encoding/base64"
	_ "golang.org/x/image/webp"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"regexp"
)

var avatarPattern = regexp.MustCompile(`^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$`)

func (q *request) profile() response {
	current := q.one("SELECT id,name,email,avatar FROM users WHERE id=?", q.user)
	v := merge(current, q.body)
	name := text(v, "name", 120, true)
	avatar := v["avatar"]
	if avatar != nil {
		s, ok := avatar.(string)
		if !ok || len(s) > 48000 {
			fail(422, "Choose a valid PNG, JPEG or WebP avatar.")
		}
		match := avatarPattern.FindStringSubmatch(s)
		if match == nil {
			fail(422, "Choose a valid PNG, JPEG or WebP avatar.")
		}
		raw, err := base64.StdEncoding.DecodeString(match[2])
		if err != nil {
			fail(422, "Choose a valid PNG, JPEG or WebP avatar.")
		}
		config, format, err := image.DecodeConfig(bytes.NewReader(raw))
		if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 256 || config.Height > 256 || format != match[1] {
			fail(422, "Avatar must be a valid image up to 256 × 256 pixels.")
		}
	}
	return response{q.one("UPDATE users SET name=?,avatar=? WHERE id=? RETURNING id,name,email,avatar", name, avatar, q.user), 200}
}
