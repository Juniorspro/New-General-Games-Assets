// SPDX-License-Identifier: MIT
#pragma once
#define AURA_GL_SOCKET "/dev/socket/aura-gl"
#define GL_HEAD 4096u
#define GL_LIMIT (16u*1024*1024)
#define GL_BYTES (GL_HEAD+GL_LIMIT)
#define GL_MAIL 0x4c474141u
#define GL_SLOTS 4
// The first 4 words are written by the client. Response data goes over
// the command area, before response[0] acknowledges the unique request.
typedef struct {
 unsigned signature,serial,used,reserved;
 unsigned reply,bytes,status,token;
} Exchange;
typedef struct {unsigned opcode,bytes,words[10];} Message;
